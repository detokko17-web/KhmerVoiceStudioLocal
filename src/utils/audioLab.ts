import { ClientAudioMetrics, EqPreset } from '../types';

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function computeWaveformPeaks(channelData: Float32Array, bins = 72): number[] {
  const step = Math.max(1, Math.floor(channelData.length / bins));
  const peaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bins; i++) {
    const start = i * step;
    const end = Math.min(channelData.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(channelData[j]);
      if (v > peak) peak = v;
    }
    if (peak > maxPeak) maxPeak = peak;
    peaks.push(peak);
  }

  return peaks.map((p) => Number(Math.max(0.06, p / maxPeak).toFixed(3)));
}

function estimateFundamentalPitch(channelData: Float32Array, sampleRate: number): number {
  const frameSize = 2048;
  const minLag = Math.floor(sampleRate / 340); // ~340 Hz upper bound
  const maxLag = Math.floor(sampleRate / 65);  // ~65 Hz lower bound
  const step = Math.floor(channelData.length / 8);

  const pitches: number[] = [];

  for (let offset = 0; offset + frameSize < channelData.length; offset += Math.max(frameSize, step)) {
    let rms = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = channelData[offset + i];
      rms += s * s;
    }
    rms = Math.sqrt(rms / frameSize);
    if (rms < 0.015) continue; // skip silence frames

    let bestLag = -1;
    let bestCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      let normA = 0;
      let normB = 0;
      for (let i = 0; i < frameSize - lag; i++) {
        const a = channelData[offset + i];
        const b = channelData[offset + i + lag];
        corr += a * b;
        normA += a * a;
        normB += b * b;
      }
      const denom = Math.sqrt(normA * normB);
      const r = denom > 0 ? corr / denom : 0;
      if (r > bestCorr) {
        bestCorr = r;
        bestLag = lag;
      }
    }

    if (bestLag > 0 && bestCorr > 0.55) {
      pitches.push(sampleRate / bestLag);
    }
  }

  if (pitches.length === 0) return 0;
  pitches.sort((a, b) => a - b);
  return Math.round(pitches[Math.floor(pitches.length / 2)]);
}

export async function analyzeAudioClient(blob: Blob): Promise<ClientAudioMetrics> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(buffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);

    let sumSq = 0;
    for (let i = 0; i < channelData.length; i++) {
      sumSq += channelData[i] * channelData[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
    const rmsDb = rms > 0 ? Number((20 * Math.log10(rms)).toFixed(1)) : -60;

    return {
      durationSec: Number(audioBuffer.duration.toFixed(2)),
      sampleRate: audioBuffer.sampleRate,
      estimatedPitchHz: estimateFundamentalPitch(channelData, audioBuffer.sampleRate),
      rmsDb,
      waveformPeaks: computeWaveformPeaks(channelData, 72),
    };
  } finally {
    await ctx.close();
  }
}

export function extractWavMetrics(wavBlob: Blob): Promise<{ durationSec: number; sampleRate: number; waveformPeaks: number[] }> {
  return analyzeAudioClient(wavBlob).then((m) => ({
    durationSec: m.durationSec,
    sampleRate: m.sampleRate,
    waveformPeaks: m.waveformPeaks,
  }));
}

function encodeAudioBufferToWav(audioBuffer: AudioBuffer): Blob {
  const numChannels = 1;
  const sampleRate = audioBuffer.sampleRate;
  const channelData = audioBuffer.getChannelData(0);
  const dataLength = channelData.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const sample = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function renderMasteredWavBlob(
  sourceBlob: Blob,
  eqPreset: EqPreset,
  playbackRate: number
): Promise<Blob> {
  if (eqPreset === 'neutral' && Math.abs(playbackRate - 1.0) < 0.01) {
    return sourceBlob;
  }

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const tempCtx = new AudioCtx();
  const decoded = await tempCtx.decodeAudioData((await sourceBlob.arrayBuffer()).slice(0));
  await tempCtx.close();

  const targetLength = Math.max(1, Math.ceil(decoded.length / playbackRate));
  const offline = new OfflineAudioContext(1, targetLength, decoded.sampleRate);

  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value = playbackRate;

  let lastNode: AudioNode = source;

  if (eqPreset === 'warm') {
    const lowShelf = offline.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 190;
    lowShelf.gain.value = 2.6;

    const highShelf = offline.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 6200;
    highShelf.gain.value = -1.6;

    lastNode.connect(lowShelf);
    lowShelf.connect(highShelf);
    lastNode = highShelf;
  } else if (eqPreset === 'broadcast') {
    const highPass = offline.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 85;

    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3100;
    presence.Q.value = 1.1;
    presence.gain.value = 2.8;

    const air = offline.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 8000;
    air.gain.value = 1.4;

    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 14;
    compressor.ratio.value = 2.8;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    lastNode.connect(highPass);
    highPass.connect(presence);
    presence.connect(air);
    air.connect(compressor);
    lastNode = compressor;
  }

  lastNode.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function countScriptTokens(text: string): {
  chars: number;
  khmerWords: number;
  englishWords: number;
  numericTokens: number;
  estSeconds: number;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { chars: 0, khmerWords: 0, englishWords: 0, numericTokens: 0, estSeconds: 0 };
  }

  const khmerChars = (trimmed.match(/[\u1780-\u17FF]/g) || []).length;
  const englishWords = (trimmed.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length;
  const numericTokens = (trimmed.match(/[$€£៛]?\d+(?:[.,:/-]\d+)*%?|[០-៩]+(?:[.,:/-][០-៩]+)*%?/g) || []).length;
  const khmerWords = Math.round(khmerChars / 4.2);

  // Typical Khmer spoken narration ~14 chars/sec + English words ~2.4 words/sec
  const estSeconds = Math.max(1, Math.round(khmerChars / 14 + englishWords * 0.45 + numericTokens * 0.9));

  return {
    chars: trimmed.length,
    khmerWords,
    englishWords,
    numericTokens,
    estSeconds,
  };
}
