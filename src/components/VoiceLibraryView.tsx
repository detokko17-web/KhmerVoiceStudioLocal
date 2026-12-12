import React, { useRef, useState } from 'react';
import { Play, Square, Trash2, CheckCircle2 } from 'lucide-react';
import { VoiceProfile } from '../types';
import { formatDuration } from '../utils/audioLab';
import { getVoiceReferenceBlob } from '../utils/localVault';
import { VoiceClonePanel } from './VoiceClonePanel';
import { WaveformScrubber } from './WaveformScrubber';

interface VoiceLibraryViewProps {
  clonedVoices: VoiceProfile[];
  presetVoices: VoiceProfile[];
  selectedVoiceId: string;
  onSelectVoice: (voiceId: string) => void;
  onSaveClone: (profile: VoiceProfile, referenceBlob: Blob) => Promise<void>;
  onDeleteClone: (voiceId: string) => Promise<void>;
}

export const VoiceLibraryView: React.FC<VoiceLibraryViewProps> = ({
  clonedVoices,
  presetVoices,
  selectedVoiceId,
  onSelectVoice,
  onSaveClone,
  onDeleteClone,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const handleAuditionClone = async (voiceId: string) => {
    const el = audioRef.current;
    if (!el) return;

    if (playingVoiceId === voiceId && !el.paused) {
      el.pause();
      setPlayingVoiceId(null);
      return;
    }

    const blob = await getVoiceReferenceBlob(voiceId);
    if (!blob) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const nextUrl = URL.createObjectURL(blob);
    setPreviewUrl(nextUrl);
    el.src = nextUrl;
    await el.play().catch(() => {});
    setPlayingVoiceId(voiceId);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <audio ref={audioRef} onEnded={() => setPlayingVoiceId(null)} />

      {/* Left: Clone creator */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Create Voice Clone</h2>
          <p className="text-sm text-slate-500 mt-1">
            Upload an MP3 or WAV speech recording. The studio extracts pitch, cadence, and vocal timbre and saves it locally on your PC.
          </p>
        </div>
        <VoiceClonePanel onSaveClone={onSaveClone} />
      </div>

      {/* Right: Cloned & Studio voices */}
      <div className="lg:col-span-7 space-y-8">
        <section className="space-y-3">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-2.5">
            <h2 className="text-base font-semibold text-slate-900">Your Cloned Voices</h2>
            <span className="text-xs font-mono-tabular text-slate-500">
              {clonedVoices.length} saved locally
            </span>
          </div>

          {clonedVoices.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No cloned voices saved yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Upload an MP3 or WAV file on the left to build your first reusable Khmer voice clone.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {clonedVoices.map((voice) => {
                const isSelected = voice.id === selectedVoiceId;
                const isPlaying = playingVoiceId === voice.id;
                return (
                  <div
                    key={voice.id}
                    className={`p-4 transition-colors ${isSelected ? 'bg-[#0F766E]/[0.04]' : 'hover:bg-slate-50/80'}`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 truncate">{voice.name}</h3>
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Active
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                          <span>{voice.genderRegister}</span>
                          <span aria-hidden="true">·</span>
                          <span>Anchor: {voice.anchorVoice}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {voice.referencePitchHz ? `${voice.referencePitchHz} Hz` : voice.speakingPace}
                          </span>
                          {voice.referenceDurationSec && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">{formatDuration(voice.referenceDurationSec)}</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-2 line-clamp-2">{voice.voiceStylePrompt}</p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAuditionClone(voice.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        >
                          {isPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                          <span>{isPlaying ? 'Stop' : 'Sample'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectVoice(voice.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            isSelected
                              ? 'bg-[#0F766E] text-white'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Use Voice'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteClone(voice.id)}
                          aria-label={`Delete ${voice.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {voice.referenceWaveform && voice.referenceWaveform.length > 0 && (
                      <div className="mt-3">
                        <WaveformScrubber peaks={voice.referenceWaveform} progress={0} variant="light" height={24} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-2.5">
            <h2 className="text-base font-semibold text-slate-900">Built-In Khmer Studio Voices</h2>
            <span className="text-xs font-mono-tabular text-slate-500">{presetVoices.length} presets</span>
          </div>

          <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {presetVoices.map((voice) => {
              const isSelected = voice.id === selectedVoiceId;
              return (
                <div
                  key={voice.id}
                  className={`p-4 flex items-center justify-between gap-4 transition-colors ${
                    isSelected ? 'bg-[#0F766E]/[0.04]' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{voice.name}</h3>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Active
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                      <span>{voice.genderRegister}</span>
                      <span aria-hidden="true">·</span>
                      <span>{voice.speakingPace}</span>
                      <span aria-hidden="true">·</span>
                      <span>{voice.toneSummary}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectVoice(voice.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#0F766E] text-white'
                        : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Use Voice'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
