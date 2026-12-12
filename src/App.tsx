import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  Volume2,
  Wand2,
} from 'lucide-react';
import { LocalSetupView } from './components/LocalSetupView';
import { MasterAudioDeck } from './components/MasterAudioDeck';
import { TakeHistoryView } from './components/TakeHistoryView';
import { VoiceClonePanel } from './components/VoiceClonePanel';
import { VoiceLibraryView } from './components/VoiceLibraryView';
import { PRESET_VOICES, SAMPLE_SCRIPTS } from './data/presets';
import {
  EqPreset,
  GeneratedTake,
  SpeakingPace,
  TtsModelMode,
  VoiceProfile,
} from './types';
import {
  base64ToBlob,
  countScriptTokens,
  extractWavMetrics,
} from './utils/audioLab';
import {
  deleteClonedVoice,
  deleteSavedTake,
  getTakeAudioBlob,
  listClonedVoices,
  listSavedTakes,
  saveClonedVoice,
  saveGeneratedTake,
} from './utils/localVault';

type AppTab = 'studio' | 'voices' | 'history' | 'local';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('studio');

  // Script state
  const [rawScript, setRawScript] = useState<string>(SAMPLE_SCRIPTS[0].text);
  const [spokenPreview, setSpokenPreview] = useState<string>('');
  const [showSpokenEditor, setShowSpokenEditor] = useState<boolean>(false);
  const [autoNormalize, setAutoNormalize] = useState<boolean>(true);
  const [normSummary, setNormSummary] = useState<string>('');
  const [isNormalizing, setIsNormalizing] = useState<boolean>(false);

  // Voice state
  const [clonedVoices, setClonedVoices] = useState<VoiceProfile[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(PRESET_VOICES[0].id);
  const [paceOverride, setPaceOverride] = useState<SpeakingPace>('Natural');
  const [modelMode, setModelMode] = useState<TtsModelMode>('clone-studio');
  const [showInlineCloner, setShowInlineCloner] = useState<boolean>(false);

  // Audio generation & deck state
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [takes, setTakes] = useState<GeneratedTake[]>([]);
  const [activeTake, setActiveTake] = useState<GeneratedTake | null>(null);
  const [activeAudioBlob, setActiveAudioBlob] = useState<Blob | null>(null);

  const allVoices = useMemo(
    () => [...clonedVoices, ...PRESET_VOICES],
    [clonedVoices]
  );

  const selectedVoice = useMemo(
    () => allVoices.find((v) => v.id === selectedVoiceId) ?? PRESET_VOICES[0],
    [allVoices, selectedVoiceId]
  );

  const tokenStats = useMemo(() => countScriptTokens(rawScript), [rawScript]);

  useEffect(() => {
    let mounted = true;
    Promise.all([listClonedVoices(), listSavedTakes()])
      .then(async ([savedVoices, savedTakes]) => {
        if (!mounted) return;
        setClonedVoices(savedVoices);
        setTakes(savedTakes);
        if (savedVoices.length > 0) {
          setSelectedVoiceId(savedVoices[0].id);
          setPaceOverride(savedVoices[0].speakingPace);
        }
        if (savedTakes.length > 0) {
          const latest = savedTakes[0];
          const blob = await getTakeAudioBlob(latest.id);
          if (mounted && blob) {
            setActiveTake(latest);
            setActiveAudioBlob(blob);
          }
        }
      })
      .catch(() => {
        // IndexedDB unavailable in restricted environments; continue with in-memory session
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectVoice = (voiceId: string) => {
    setSelectedVoiceId(voiceId);
    const found = allVoices.find((v) => v.id === voiceId);
    if (found) {
      setPaceOverride(found.speakingPace);
    }
  };

  const handleSaveClone = async (profile: VoiceProfile, referenceBlob: Blob) => {
    await saveClonedVoice(profile, referenceBlob);
    setClonedVoices((prev) => [profile, ...prev]);
    setSelectedVoiceId(profile.id);
    setPaceOverride(profile.speakingPace);
    setShowInlineCloner(false);
    setStatusNotice(`Saved cloned voice "${profile.name}" to your local Voice Vault.`);
    setTimeout(() => setStatusNotice(null), 4000);
  };

  const handleDeleteClone = async (voiceId: string) => {
    await deleteClonedVoice(voiceId);
    setClonedVoices((prev) => prev.filter((v) => v.id !== voiceId));
    if (selectedVoiceId === voiceId) {
      setSelectedVoiceId(PRESET_VOICES[0].id);
    }
  };

  const handlePreviewNormalization = async () => {
    if (!rawScript.trim()) return;
    setErrorBanner(null);
    setIsNormalizing(true);
    try {
      const res = await fetch('/api/script/normalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: rawScript,
          readingStyle: paceOverride.toLowerCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to normalize numbers in script.');
      }
      setSpokenPreview(data.normalizedScript || rawScript);
      setNormSummary(data.changesSummary || '');
      setShowSpokenEditor(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Normalization failed.');
    } finally {
      setIsNormalizing(false);
    }
  };

  const handleGenerateVoiceover = async () => {
    if (!rawScript.trim()) {
      setErrorBanner('Please paste a Khmer or bilingual script into the editor first.');
      return;
    }

    setErrorBanner(null);
    setStatusNotice(null);
    setIsGenerating(true);

    try {
      const useExplicitSpoken = showSpokenEditor && spokenPreview.trim().length > 0;
      const res = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: rawScript,
          spokenText: useExplicitSpoken ? spokenPreview : undefined,
          autoNormalize,
          anchorVoice: selectedVoice.anchorVoice,
          stylePrompt: selectedVoice.voiceStylePrompt,
          pace: paceOverride,
          modelMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voiceover generation failed.');
      }

      if (data.spokenScript) {
        setSpokenPreview(data.spokenScript);
      }
      if (data.normalizationNote) {
        setNormSummary(data.normalizationNote);
      }

      const wavBlob = base64ToBlob(data.audioBase64, 'audio/wav');
      const wavMetrics = await extractWavMetrics(wavBlob);

      const newTake: GeneratedTake = {
        id: `take-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: rawScript.trim().slice(0, 48),
        rawScript: rawScript.trim(),
        spokenScript: data.spokenScript || rawScript.trim(),
        voiceId: selectedVoice.id,
        voiceName: selectedVoice.name,
        anchorVoice: selectedVoice.anchorVoice,
        modelMode,
        eqPreset: selectedVoice.recommendedEq || 'broadcast',
        playbackRate: 1.0,
        durationSec: wavMetrics.durationSec,
        sampleRate: wavMetrics.sampleRate,
        byteLength: wavBlob.size,
        waveformPeaks: wavMetrics.waveformPeaks,
        createdAt: Date.now(),
      };

      await saveGeneratedTake(newTake, wavBlob).catch(() => {});
      setTakes((prev) => [newTake, ...prev]);
      setActiveTake(newTake);
      setActiveAudioBlob(wavBlob);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to generate voiceover.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLoadTakeToDeck = async (take: GeneratedTake) => {
    const blob = await getTakeAudioBlob(take.id);
    if (!blob) {
      setErrorBanner('Audio file for this take is no longer in local browser storage.');
      return;
    }
    setActiveTake(take);
    setActiveAudioBlob(blob);
    setActiveTab('studio');
  };

  const handleDeleteTake = async (takeId: string) => {
    await deleteSavedTake(takeId);
    setTakes((prev) => prev.filter((t) => t.id !== takeId));
    if (activeTake?.id === takeId) {
      setActiveTake(null);
      setActiveAudioBlob(null);
    }
  };

  const handleDeckEqChange = (eq: EqPreset) => {
    if (!activeTake) return;
    const updated = { ...activeTake, eqPreset: eq };
    setActiveTake(updated);
    setTakes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeckRateChange = (rate: number) => {
    if (!activeTake) return;
    const updated = { ...activeTake, playbackRate: rate };
    setActiveTake(updated);
    setTakes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('studio');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Khmer Voice Studio
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {(
              [
                { id: 'studio', label: 'Studio' },
                { id: 'voices', label: 'Voice Clones' },
                { id: 'history', label: 'Take History' },
                { id: 'local', label: 'Local PC Guide' },
              ] as { id: AppTab; label: string }[]
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                    isActive
                      ? 'text-slate-900 border-[#0F766E]'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('voices')}
              className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clone MP3 / WAV
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {(
            [
              { id: 'studio', label: 'Studio' },
              { id: 'voices', label: 'Voice Clones' },
              { id: 'history', label: 'Take History' },
              { id: 'local', label: 'Local PC Guide' },
            ] as { id: AppTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-2 py-1 rounded whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-7 space-y-6">
        {errorBanner && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start justify-between gap-4 text-sm text-red-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-medium text-red-700 hover:text-red-900 whitespace-nowrap cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {statusNotice && (
          <div className="rounded-xl border border-[#0F766E]/30 bg-[#0F766E]/5 px-4 py-3 flex items-center gap-2.5 text-sm text-[#0F766E]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {activeTab === 'studio' && (
          <div className="space-y-6">
            {/* Main 2-column Studio Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left Focal Anchor: Script Editor */}
              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                        Khmer &amp; Bilingual Script
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Paste Khmer text, Arabic or Khmer numbers, currencies, and English words.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {SAMPLE_SCRIPTS.map((sample) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => {
                            setRawScript(sample.text);
                            setSpokenPreview('');
                            setShowSpokenEditor(false);
                          }}
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {sample.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setRawScript('');
                          setSpokenPreview('');
                          setShowSpokenEditor(false);
                        }}
                        className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <textarea
                    value={rawScript}
                    onChange={(e) => {
                      setRawScript(e.target.value);
                      if (showSpokenEditor) {
                        setShowSpokenEditor(false);
                      }
                    }}
                    rows={8}
                    placeholder="សូមបញ្ចូលអត្ថបទភាសាខ្មែរ លេខ (2026, $150, 25%) ឬពាក្យអង់គ្លេសនៅទីនេះ..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/40 px-4 py-3.5 font-khmer text-[18px] leading-[1.85] text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#0F766E] transition-colors resize-y"
                  />

                  {/* Unboxed Token Metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
                      <span>{tokenStats.chars} chars</span>
                      <span aria-hidden="true">·</span>
                      <span>~{tokenStats.khmerWords} Khmer words</span>
                      <span aria-hidden="true">·</span>
                      <span>{tokenStats.englishWords} English</span>
                      <span aria-hidden="true">·</span>
                      <span>{tokenStats.numericTokens} numbers</span>
                      <span aria-hidden="true">·</span>
                      <span>Est. {tokenStats.estSeconds}s</span>
                    </div>

                    <button
                      type="button"
                      onClick={handlePreviewNormalization}
                      disabled={isNormalizing || !rawScript.trim()}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:text-[#0D655E] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isNormalizing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>{isNormalizing ? 'Converting numbers...' : 'Preview Spoken Khmer Numbers'}</span>
                    </button>
                  </div>

                  {showSpokenEditor && (
                    <div className="pt-4 border-t border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-800">
                          Spoken Reading Script (Editable before synthesis)
                        </label>
                        {normSummary && (
                          <span className="text-xs text-slate-500 truncate max-w-sm">{normSummary}</span>
                        )}
                      </div>
                      <textarea
                        value={spokenPreview}
                        onChange={(e) => setSpokenPreview(e.target.value)}
                        rows={4}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-khmer text-base leading-[1.8] text-slate-800 focus:bg-white focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="pt-5 mt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoNormalize}
                        onChange={(e) => setAutoNormalize(e.target.checked)}
                        className="rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                      />
                      <span>Auto-read numbers &amp; currency in Khmer</span>
                    </label>

                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setModelMode('clone-studio')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          modelMode === 'clone-studio'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Clone Fidelity
                      </button>
                      <button
                        type="button"
                        onClick={() => setModelMode('fast-lite')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          modelMode === 'fast-lite'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Fast Draft
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateVoiceover}
                    disabled={isGenerating || !rawScript.trim()}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0F172A] text-white text-sm font-semibold hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Generating Voiceover...</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4" />
                        <span>Generate Voiceover</span>
                      </>
                    )}
                  </button>
                </div>
              </section>

              {/* Right Column: Active Voice, Quick Selector & MP3/WAV Cloner */}
              <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[#0F766E]">
                        {selectedVoice.sourceType === 'cloned' ? 'Cloned Voice Profile' : 'Studio Voice Preset'}
                      </p>
                      <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{selectedVoice.name}</h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                        <span>{selectedVoice.genderRegister}</span>
                        <span aria-hidden="true">·</span>
                        <span>Anchor: {selectedVoice.anchorVoice}</span>
                        {selectedVoice.referencePitchHz ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{selectedVoice.referencePitchHz} Hz</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowInlineCloner((v) => !v)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {showInlineCloner ? 'Hide Cloner' : '+ Clone MP3 / WAV'}
                    </button>
                  </div>

                  {/* Pace selector */}
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <span className="text-xs font-medium text-slate-600">Delivery Pace</span>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['Measured', 'Natural', 'Brisk'] as SpeakingPace[]).map((pace) => (
                        <button
                          key={pace}
                          type="button"
                          onClick={() => setPaceOverride(pace)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            paceOverride === pace
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {pace}
                        </button>
                      ))}
                    </div>
                  </div>

                  {showInlineCloner ? (
                    <div className="pt-3 border-t border-slate-200">
                      <VoiceClonePanel onSaveClone={handleSaveClone} compact />
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">Select Voice</span>
                        <span className="font-mono-tabular text-slate-500">
                          {clonedVoices.length} cloned · {PRESET_VOICES.length} built-in
                        </span>
                      </div>

                      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {allVoices.map((voice) => {
                          const isSelected = voice.id === selectedVoice.id;
                          return (
                            <button
                              key={voice.id}
                              type="button"
                              onClick={() => handleSelectVoice(voice.id)}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                isSelected ? 'bg-[#0F766E]/[0.06]' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium text-slate-900 truncate">{voice.name}</span>
                                  {voice.sourceType === 'cloned' && (
                                    <span className="text-[11px] font-medium text-[#0F766E] whitespace-nowrap">
                                      Cloned
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-500 truncate">
                                  {voice.genderRegister} · {voice.toneSummary}
                                </p>
                              </div>
                              <span
                                className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                                  isSelected ? 'text-[#0F766E]' : 'text-slate-400'
                                }`}
                              >
                                {isSelected ? 'Active' : 'Select'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {!showInlineCloner && (
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span>Upload MP3 or WAV to clone any speaker locally</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowInlineCloner(true)}
                      className="font-semibold text-slate-900 hover:text-[#0F766E] whitespace-nowrap cursor-pointer"
                    >
                      Open Cloner
                    </button>
                  </div>
                )}
              </aside>
            </div>

            {/* Master Audio Playback & Mastering Deck */}
            <MasterAudioDeck
              activeTake={activeTake}
              audioBlob={activeAudioBlob}
              isGenerating={isGenerating}
              onEqChange={handleDeckEqChange}
              onRateChange={handleDeckRateChange}
            />
          </div>
        )}

        {activeTab === 'voices' && (
          <VoiceLibraryView
            clonedVoices={clonedVoices}
            presetVoices={PRESET_VOICES}
            selectedVoiceId={selectedVoice.id}
            onSelectVoice={(id) => {
              handleSelectVoice(id);
              setActiveTab('studio');
            }}
            onSaveClone={handleSaveClone}
            onDeleteClone={handleDeleteClone}
          />
        )}

        {activeTab === 'history' && (
          <TakeHistoryView
            takes={takes}
            activeTakeId={activeTake?.id || null}
            onLoadTakeToDeck={handleLoadTakeToDeck}
            onRestoreScript={(raw, spoken) => {
              setRawScript(raw);
              setSpokenPreview(spoken);
              setShowSpokenEditor(Boolean(spoken && spoken !== raw));
              setActiveTab('studio');
            }}
            onDeleteTake={handleDeleteTake}
          />
        )}

        {activeTab === 'local' && <LocalSetupView />}
      </main>
    </div>
  );
}
