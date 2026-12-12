import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, RotateCw, SlidersHorizontal } from 'lucide-react';
import { EqPreset, GeneratedTake } from '../types';
import { formatDuration, renderMasteredWavBlob } from '../utils/audioLab';
import { WaveformScrubber } from './WaveformScrubber';

interface MasterAudioDeckProps {
  activeTake: GeneratedTake | null;
  audioBlob: Blob | null;
  isGenerating: boolean;
  onEqChange: (eq: EqPreset) => void;
  onRateChange: (rate: number) => void;
}

export const MasterAudioDeck: React.FC<MasterAudioDeckProps> = ({
  activeTake,
  audioBlob,
  isGenerating,
  onEqChange,
  onRateChange,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const lowShelfRef = useRef<BiquadFilterNode | null>(null);
  const highPassRef = useRef<BiquadFilterNode | null>(null);
  const presenceRef = useRef<BiquadFilterNode | null>(null);
  const highShelfRef = useRef<BiquadFilterNode | null>(null);

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isExporting, setIsExporting] = useState(false);

  const eqPreset: EqPreset = activeTake?.eqPreset ?? 'broadcast';
  const playbackRate: number = activeTake?.playbackRate ?? 1.0;

  useEffect(() => {
    if (!audioBlob) {
      setObjectUrl(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const url = URL.createObjectURL(audioBlob);
    setObjectUrl(url);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeTake?.durationSec || 0);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [audioBlob, activeTake?.id, activeTake?.durationSec]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
  }, [playbackRate, objectUrl]);

  useEffect(() => {
    if (!lowShelfRef.current || !highPassRef.current || !presenceRef.current || !highShelfRef.current) {
      return;
    }

    if (eqPreset === 'neutral') {
      highPassRef.current.frequency.value = 20;
      lowShelfRef.current.gain.value = 0;
      presenceRef.current.gain.value = 0;
      highShelfRef.current.gain.value = 0;
    } else if (eqPreset === 'warm') {
      highPassRef.current.frequency.value = 40;
      lowShelfRef.current.frequency.value = 190;
      lowShelfRef.current.gain.value = 2.6;
      presenceRef.current.gain.value = 0.5;
      highShelfRef.current.frequency.value = 6200;
      highShelfRef.current.gain.value = -1.6;
    } else {
      highPassRef.current.frequency.value = 85;
      lowShelfRef.current.gain.value = 0;
      presenceRef.current.frequency.value = 3100;
      presenceRef.current.gain.value = 2.8;
      highShelfRef.current.frequency.value = 8000;
      highShelfRef.current.gain.value = 1.4;
    }
  }, [eqPreset]);

  const ensureAudioGraph = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.Q.value = 1.1;
      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';

      source.connect(highPass);
      highPass.connect(lowShelf);
      lowShelf.connect(presence);
      presence.connect(highShelf);
      highShelf.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      highPassRef.current = highPass;
      lowShelfRef.current = lowShelf;
      presenceRef.current = presence;
      highShelfRef.current = highShelf;

      // Apply initial EQ curve immediately
      if (eqPreset === 'warm') {
        highPass.frequency.value = 40;
        lowShelf.frequency.value = 190;
        lowShelf.gain.value = 2.6;
        presence.gain.value = 0.5;
        highShelf.frequency.value = 6200;
        highShelf.gain.value = -1.6;
      } else if (eqPreset === 'broadcast') {
        highPass.frequency.value = 85;
        lowShelf.gain.value = 0;
        presence.frequency.value = 3100;
        presence.gain.value = 2.8;
        highShelf.frequency.value = 8000;
        highShelf.gain.value = 1.4;
      }
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !objectUrl) return;
    ensureAudioGraph();
    if (el.paused) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (deltaSec: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    el.currentTime = Math.max(0, Math.min(duration, el.currentTime + deltaSec));
    setCurrentTime(el.currentTime);
  };

  const handleScrub = (ratio: number) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  const handleDownloadWav = async () => {
    if (!audioBlob || !activeTake) return;
    setIsExporting(true);
    try {
      const mastered = await renderMasteredWavBlob(audioBlob, eqPreset, playbackRate);
      const url = URL.createObjectURL(mastered);
      const link = document.createElement('a');
      const safeName = activeTake.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      link.href = url;
      link.download = `khmer-voiceover-${safeName}-${activeTake.id.slice(0, 6)}.wav`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  const effectiveDuration = duration || activeTake?.durationSec || 0;
  const progress = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;

  return (
    <section
      aria-label="Master audio playback console"
      className="bg-[#0F172A] text-slate-100 rounded-xl border border-slate-800 px-5 py-4"
    >
      <audio
        ref={audioRef}
        src={objectUrl || undefined}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />

      <div className="flex flex-col lg:flex-row lg:items-center gap-5">
        {/* Transport controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => seekBy(-5)}
            disabled={!objectUrl || isGenerating}
            aria-label="Skip back 5 seconds"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            disabled={!objectUrl || isGenerating}
            aria-label={isPlaying ? 'Pause voiceover' : 'Play voiceover'}
            className="h-11 w-11 inline-flex items-center justify-center rounded-lg bg-[#14B8A6] text-slate-950 hover:bg-[#2DD4BF] disabled:bg-slate-700 disabled:text-slate-400 transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => seekBy(5)}
            disabled={!objectUrl || isGenerating}
            aria-label="Skip forward 5 seconds"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>

        {/* Waveform + Metadata */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-4 mb-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-300 truncate">
              {isGenerating ? (
                <span className="text-[#2DD4BF] font-medium">Synthesizing Khmer studio WAV...</span>
              ) : activeTake ? (
                <>
                  <span className="font-medium text-white truncate">{activeTake.voiceName}</span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                    {Math.round((activeTake.sampleRate || 24000) / 1000)} kHz WAV
                  </span>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-slate-400 font-mono-tabular whitespace-nowrap">
                    {(activeTake.byteLength / 1024).toFixed(0)} KB
                  </span>
                </>
              ) : (
                <span className="text-slate-400">Paste a Khmer script above and click Generate Voiceover to audition and export WAV</span>
              )}
            </div>

            <div className="font-mono-tabular text-xs text-slate-300 whitespace-nowrap shrink-0">
              {formatDuration(currentTime / playbackRate)} <span className="text-slate-600">/</span>{' '}
              {formatDuration(effectiveDuration / playbackRate)}
            </div>
          </div>

          <WaveformScrubber
            peaks={activeTake?.waveformPeaks || []}
            progress={progress}
            onSeek={objectUrl ? handleScrub : undefined}
            variant="dark"
            height={40}
            disabled={!objectUrl || isGenerating}
          />
        </div>

        {/* Mastering EQ + Speed + Download */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-slate-700/70">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-1" />
            {(['broadcast', 'warm', 'neutral'] as EqPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onEqChange(preset)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  eqPreset === preset
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-slate-700/70">
            {[0.85, 1.0, 1.15].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onRateChange(rate)}
                className={`px-2 py-1 text-xs font-mono-tabular rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  Math.abs(playbackRate - rate) < 0.01
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {rate.toFixed(2).replace(/\.00$/, '')}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadWav}
            disabled={!objectUrl || isGenerating || isExporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 disabled:bg-slate-800 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Exporting...' : 'Download WAV'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
