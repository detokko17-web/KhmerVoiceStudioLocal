import React, { useRef, useState } from 'react';
import { Mic, Play, Square, Upload, Check, AlertCircle, Loader2 } from 'lucide-react';
import { AnchorVoice, ClientAudioMetrics, EqPreset, SpeakingPace, VoiceProfile } from '../types';
import { analyzeAudioClient, blobToBase64, formatDuration } from '../utils/audioLab';
import { WaveformScrubber } from './WaveformScrubber';

interface VoiceClonePanelProps {
  onSaveClone: (profile: VoiceProfile, referenceBlob: Blob) => Promise<void>;
  compact?: boolean;
}

const ANCHOR_OPTIONS: { value: AnchorVoice; label: string }[] = [
  { value: 'Kore', label: 'Kore (Clear Female)' },
  { value: 'Zephyr', label: 'Zephyr (Warm Female)' },
  { value: 'Charon', label: 'Charon (Deep Male)' },
  { value: 'Fenrir', label: 'Fenrir (Textured Male)' },
  { value: 'Puck', label: 'Puck (Bright Male)' },
];

export const VoiceClonePanel: React.FC<VoiceClonePanelProps> = ({ onSaveClone, compact = false }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sampleBlob, setSampleBlob] = useState<Blob | null>(null);
  const [sampleUrl, setSampleUrl] = useState<string | null>(null);
  const [sampleFileName, setSampleFileName] = useState<string>('');
  const [metrics, setMetrics] = useState<ClientAudioMetrics | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // Editable cloned profile fields after analysis
  const [voiceName, setVoiceName] = useState('');
  const [anchorVoice, setAnchorVoice] = useState<AnchorVoice>('Kore');
  const [genderRegister, setGenderRegister] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState('');
  const [speakingPace, setSpeakingPace] = useState<SpeakingPace>('Natural');
  const [toneSummary, setToneSummary] = useState('');
  const [transcriptSample, setTranscriptSample] = useState('');
  const [stylePrompt, setStylePrompt] = useState('');
  const [recommendedEq, setRecommendedEq] = useState<EqPreset>('broadcast');
  const [recommendedPitchShift, setRecommendedPitchShift] = useState(0);
  const [readyToSave, setReadyToSave] = useState(false);

  const resetDraft = () => {
    if (sampleUrl) URL.revokeObjectURL(sampleUrl);
    setSampleBlob(null);
    setSampleUrl(null);
    setSampleFileName('');
    setMetrics(null);
    setReadyToSave(false);
    setErrorMsg(null);
  };

  const processAudioSample = async (blob: Blob, fileName: string, mimeType: string) => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setReadyToSave(false);

    if (blob.size > 15 * 1024 * 1024) {
      setErrorMsg('Reference audio must be under 15 MB (10–45 seconds of clean speech works best).');
      setIsAnalyzing(false);
      return;
    }

    try {
      const clientMetrics = await analyzeAudioClient(blob);
      if (clientMetrics.durationSec < 1.5) {
        setErrorMsg('Audio sample is too short. Please provide at least 2 seconds of clear speech.');
        setIsAnalyzing(false);
        return;
      }

      if (sampleUrl) URL.revokeObjectURL(sampleUrl);
      const url = URL.createObjectURL(blob);
      setSampleBlob(blob);
      setSampleUrl(url);
      setSampleFileName(fileName);
      setMetrics(clientMetrics);

      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/voices/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName,
          mimeType,
          audioBase64,
          clientMetrics: {
            durationSec: clientMetrics.durationSec,
            sampleRate: clientMetrics.sampleRate,
            estimatedPitchHz: clientMetrics.estimatedPitchHz,
            rmsDb: clientMetrics.rmsDb,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze reference audio.');
      }

      setVoiceName(data.suggestedName || fileName.replace(/\.[^.]+$/, ''));
      setAnchorVoice(data.anchorVoice || 'Kore');
      setGenderRegister(data.genderRegister || 'Custom Voice');
      setDetectedLanguage(data.detectedLanguage || 'Khmer');
      setSpeakingPace(data.speakingPace || 'Natural');
      setToneSummary(data.toneSummary || 'Balanced resonance · Natural cadence');
      setTranscriptSample(data.transcriptSample || '');
      setStylePrompt(data.voiceStylePrompt || '');
      setRecommendedEq(data.recommendedEq || 'broadcast');
      setRecommendedPitchShift(data.recommendedPitchShift || 0);
      setReadyToSave(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process voice sample.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    const validExt = /\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name);
    const validMime = file.type.startsWith('audio/');
    if (!validExt && !validMime) {
      setErrorMsg('Please upload an MP3 or WAV audio file.');
      return;
    }
    const mime = file.type || (file.name.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mp3');
    processAudioSample(file, file.name, mime);
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const recorded = new Blob(recordedChunksRef.current, { type: mimeType });
        processAudioSample(recorded, `mic-sample-${Date.now().toString().slice(-4)}.webm`, mimeType);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('Microphone access was denied. You can still upload an MP3 or WAV file.');
    }
  };

  const handleSave = async () => {
    if (!sampleBlob || !metrics || !voiceName.trim()) return;
    setIsSaving(true);
    try {
      const profile: VoiceProfile = {
        id: `clone-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: voiceName.trim(),
        sourceType: 'cloned',
        anchorVoice,
        genderRegister,
        detectedLanguage,
        speakingPace,
        toneSummary,
        voiceStylePrompt: stylePrompt.trim(),
        recommendedEq,
        recommendedPitchShift,
        referenceFileName: sampleFileName,
        referenceMimeType: sampleBlob.type,
        referenceDurationSec: metrics.durationSec,
        referencePitchHz: metrics.estimatedPitchHz,
        referenceSampleRate: metrics.sampleRate,
        referenceWaveform: metrics.waveformPeaks,
        transcriptSample,
        createdAt: Date.now(),
      };
      await onSaveClone(profile, sampleBlob);
      resetDraft();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save voice profile locally.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSamplePreview = () => {
    const el = previewAudioRef.current;
    if (!el || !sampleUrl) return;
    if (el.paused) {
      el.play().then(() => setIsPlayingPreview(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlayingPreview(false);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.wav,audio/mpeg,audio/wav,audio/mp3,audio/x-wav"
        className="hidden"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {sampleUrl && (
        <audio
          ref={previewAudioRef}
          src={sampleUrl}
          onEnded={() => setIsPlayingPreview(false)}
        />
      )}

      {!readyToSave && !isAnalyzing && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-xl border border-dashed transition-colors ${
            isDragging
              ? 'border-[#0F766E] bg-[#0F766E]/5'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          } ${compact ? 'p-4' : 'p-6'}`}
        >
          <div className="flex flex-col items-center text-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Clone a voice from MP3 or WAV
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Drop 5–45 seconds of clean speech. Acoustic pitch, cadence, and Khmer-English timbre are extracted locally.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Upload MP3 / WAV
              </button>
              <button
                type="button"
                onClick={toggleRecording}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isRecording
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{isRecording ? 'Stop Recording' : 'Record Mic'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isAnalyzing && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#0F766E] animate-spin shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Analyzing vocal acoustics...</p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Measuring pitch contour, speaking cadence, and Khmer timbre profile for {sampleFileName || 'sample'}
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {readyToSave && metrics && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#0F766E]">Voice DNA Extracted</p>
              <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{sampleFileName}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-tabular">
                <span>{formatDuration(metrics.durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{metrics.estimatedPitchHz > 0 ? `${metrics.estimatedPitchHz} Hz F0` : 'Auto Pitch'}</span>
                <span aria-hidden="true">·</span>
                <span>{Math.round(metrics.sampleRate / 1000)} kHz</span>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleSamplePreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlayingPreview ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              <span>{isPlayingPreview ? 'Stop' : 'Audition'}</span>
            </button>
          </div>

          <WaveformScrubber peaks={metrics.waveformPeaks} progress={0} variant="light" height={32} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cloned Voice Name</label>
              <input
                type="text"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                placeholder="e.g. Sokha Studio"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Matched Acoustic Anchor</label>
              <select
                value={anchorVoice}
                onChange={(e) => setAnchorVoice(e.target.value as AnchorVoice)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#0F766E]"
              >
                {ANCHOR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pacing</label>
              <select
                value={speakingPace}
                onChange={(e) => setSpeakingPace(e.target.value as SpeakingPace)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="Measured">Measured</option>
                <option value="Natural">Natural</option>
                <option value="Brisk">Brisk</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mastering EQ</label>
              <select
                value={recommendedEq}
                onChange={(e) => setRecommendedEq(e.target.value as EqPreset)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#0F766E]"
              >
                <option value="broadcast">Broadcast Crisp</option>
                <option value="warm">Warm Narration</option>
                <option value="neutral">Neutral Raw</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Extracted Vocal Style Directive
            </label>
            <textarea
              rows={3}
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed text-slate-700 focus:outline-none focus:border-[#0F766E]"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={resetDraft}
              className="px-3 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || !voiceName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save to Voice Vault'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
