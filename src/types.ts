export type AnchorVoice = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type EqPreset = 'neutral' | 'warm' | 'broadcast';

export type SpeakingPace = 'Measured' | 'Natural' | 'Brisk';

export type TtsModelMode = 'clone-studio' | 'fast-lite';

export interface VoiceProfile {
  id: string;
  name: string;
  sourceType: 'preset' | 'cloned';
  anchorVoice: AnchorVoice;
  genderRegister: string;
  detectedLanguage: string;
  speakingPace: SpeakingPace;
  toneSummary: string;
  voiceStylePrompt: string;
  recommendedEq: EqPreset;
  recommendedPitchShift: number;
  referenceFileName?: string;
  referenceMimeType?: string;
  referenceDurationSec?: number;
  referencePitchHz?: number;
  referenceSampleRate?: number;
  referenceWaveform?: number[];
  transcriptSample?: string;
  createdAt: number;
}

export interface NormalizationResult {
  normalizedScript: string;
  changesSummary: string;
  detectedTokens: {
    khmerWords: number;
    englishWords: number;
    numericTokens: number;
  };
}

export interface GeneratedTake {
  id: string;
  title: string;
  rawScript: string;
  spokenScript: string;
  voiceId: string;
  voiceName: string;
  anchorVoice: AnchorVoice;
  modelMode: TtsModelMode;
  eqPreset: EqPreset;
  playbackRate: number;
  durationSec: number;
  sampleRate: number;
  byteLength: number;
  waveformPeaks: number[];
  createdAt: number;
}

export interface ClientAudioMetrics {
  durationSec: number;
  sampleRate: number;
  estimatedPitchHz: number;
  rmsDb: number;
  waveformPeaks: number[];
}
