import { VoiceProfile } from '../types';

export const PRESET_VOICES: VoiceProfile[] = [
  {
    id: 'preset-bopha-news',
    name: 'Bopha Newsroom',
    sourceType: 'preset',
    anchorVoice: 'Kore',
    genderRegister: 'Clear Soprano',
    detectedLanguage: 'Khmer & English',
    speakingPace: 'Natural',
    toneSummary: 'Crisp articulation · Broadcast clarity · Neutral balance',
    voiceStylePrompt:
      'Polished female Cambodian news anchor in her early 30s. Crisp Khmer consonant clarity, steady journalistic cadence, confident neutral warmth, and seamless English loanword pronunciation.',
    recommendedEq: 'broadcast',
    recommendedPitchShift: 0,
    createdAt: 1,
  },
  {
    id: 'preset-sovann-doc',
    name: 'Sovann Documentary',
    sourceType: 'preset',
    anchorVoice: 'Charon',
    genderRegister: 'Deep Baritone',
    detectedLanguage: 'Khmer & English',
    speakingPace: 'Measured',
    toneSummary: 'Rich chest warmth · Calm pacing · Authoritative presence',
    voiceStylePrompt:
      'Experienced male Cambodian documentary narrator in his 40s. Deep resonant baritone, calm unhurried phrasing, thoughtful breathing pauses at punctuation, warm storytelling authority.',
    recommendedEq: 'warm',
    recommendedPitchShift: 0,
    createdAt: 2,
  },
  {
    id: 'preset-vicheka-promo',
    name: 'Vicheka Commercial',
    sourceType: 'preset',
    anchorVoice: 'Zephyr',
    genderRegister: 'Warm Alto',
    detectedLanguage: 'Khmer & English',
    speakingPace: 'Natural',
    toneSummary: 'Friendly tone · Smooth melody · Inviting warmth',
    voiceStylePrompt:
      'Warm, approachable female Khmer brand presenter. Natural conversational smile, smooth rhythmic flow, expressive emphasis on numbers and key product benefits.',
    recommendedEq: 'broadcast',
    recommendedPitchShift: 0,
    createdAt: 3,
  },
  {
    id: 'preset-kosal-explainer',
    name: 'Kosal Tech & Finance',
    sourceType: 'preset',
    anchorVoice: 'Puck',
    genderRegister: 'Bright Tenor',
    detectedLanguage: 'Khmer & English',
    speakingPace: 'Brisk',
    toneSummary: 'Energetic clarity · Bilingual fluency · Upbeat cadence',
    voiceStylePrompt:
      'Articulate young male Cambodian tech and finance creator. Clean energetic delivery, sharp enunciation of numbers, percentages, and English terms mixed naturally into everyday Khmer.',
    recommendedEq: 'broadcast',
    recommendedPitchShift: 0,
    createdAt: 4,
  },
  {
    id: 'preset-dara-story',
    name: 'Dara Classic',
    sourceType: 'preset',
    anchorVoice: 'Fenrir',
    genderRegister: 'Textured Baritone',
    detectedLanguage: 'Khmer',
    speakingPace: 'Measured',
    toneSummary: 'Earthy texture · Narrative gravitas · Gentle cadence',
    voiceStylePrompt:
      'Seasoned male Khmer audiobook and cultural storyteller. Grounded, textured vocal tone with natural breath control and rich emotional depth.',
    recommendedEq: 'warm',
    recommendedPitchShift: 0,
    createdAt: 5,
  },
];

export interface SampleScript {
  id: string;
  label: string;
  text: string;
}

export const SAMPLE_SCRIPTS: SampleScript[] = [
  {
    id: 'sample-bilingual-promo',
    label: 'Bilingual Promo (KH + EN + $)',
    text: 'សួស្តីអ្នកទាំងអស់គ្នា! នៅក្នុងឆ្នាំ 2026 នេះ Smart Studio Pro ជួយឱ្យអ្នកផលិតសំឡេង Voiceover ជាភាសាខ្មែរបានយ៉ាងរហ័ស និងច្បាស់ល្អ។ តម្លៃពិសេសត្រឹមតែ $19.99 ក្នុងមួយខែ ឬបញ្ចុះតម្លៃ 25% សម្រាប់កញ្ចប់ប្រចាំឆ្នាំ។',
  },
  {
    id: 'sample-finance-numbers',
    label: 'Finance & Numbers',
    text: 'របាយការណ៍សេដ្ឋកិច្ចប្រចាំត្រីមាសទី 3 ឆ្នាំ ២០២៦ បង្ហាញថា ការនាំចេញសរុបបានកើនឡើង 14.8% ដែលស្មើនឹងទឹកប្រាក់ 1,250 លានដុល្លារ។ សម្រាប់ព័ត៌មានបន្ថែម សូមទាក់ទងលេខ 012 345 678 នៅម៉ោង 08:30 AM ។',
  },
  {
    id: 'sample-youtube-intro',
    label: 'YouTube Tech Review',
    text: 'ស្វាគមន៍មកកាន់ឆានែលរបស់យើង! ថ្ងៃនេះយើងនឹងធ្វើការ Review លើកាមេរ៉ាថ្មីដែលមានកម្រិត 4K 60fps និងថាមពលថ្មប្រើបានដល់ 12 ម៉ោង។ តើវាសមនឹងតម្លៃ $899 ដែរឬទេ? តោះតាមដានទាំងអស់គ្នា!',
  },
];
