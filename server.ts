import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return {
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
    ttsAi: new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    }),
  };
}

const clients = getClients();

function parseApiError(err: unknown): { status: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('403')) {
    return {
      status: 403,
      code: 'API_KEY_ERROR',
      message: 'API key missing or rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      code: 'RATE_LIMIT',
      message: 'Rate limit reached on the Gemini API. Please wait a few seconds and try again.',
    };
  }
  if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'Requested speech model was unavailable. Please verify model configuration.',
    };
  }
  return {
    status: 500,
    code: 'GENERATION_ERROR',
    message: rawMessage || 'Unexpected studio server error.',
  };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

/**
 * Extracts raw PCM payload and audio format metadata from a RIFF/WAVE buffer.
 */
function parseWavBuffer(wavBuffer: Buffer): {
  pcmData: Buffer;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
} {
  if (wavBuffer.length < 44 || wavBuffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
    throw new Error('Invalid WAV container received from speech engine.');
  }
  const numChannels = wavBuffer.readUInt16LE(22);
  const sampleRate = wavBuffer.readUInt32LE(24);
  const bitsPerSample = wavBuffer.readUInt16LE(34);

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      const start = offset + 8;
      const end = Math.min(start + chunkSize, wavBuffer.length);
      return {
        pcmData: wavBuffer.subarray(start, end),
        numChannels,
        sampleRate,
        bitsPerSample,
      };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  return {
    pcmData: wavBuffer.subarray(44),
    numChannels,
    sampleRate,
    bitsPerSample,
  };
}

function mergeWavBuffers(wavBuffers: Buffer[]): Buffer {
  if (wavBuffers.length === 1) {
    return wavBuffers[0];
  }

  const parsed = wavBuffers.map(parseWavBuffer);
  const { numChannels, sampleRate, bitsPerSample } = parsed[0];

  // Insert 180ms of clean digital silence between joined sentences for natural breath pacing
  const silenceBytes = Math.floor(sampleRate * 0.18) * numChannels * (bitsPerSample / 8);
  const silencePad = Buffer.alloc(silenceBytes, 0);

  const segments: Buffer[] = [];
  parsed.forEach((chunk, index) => {
    segments.push(chunk.pcmData);
    if (index < parsed.length - 1) {
      segments.push(silencePad);
    }
  });

  const combinedPcm = Buffer.concat(segments);
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + combinedPcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(combinedPcm.length, 40);

  return Buffer.concat([header, combinedPcm]);
}

function splitScriptIntoChunks(script: string, maxChars = 520): string[] {
  const clean = script.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  // Split by newlines or Khmer/Latin sentence terminators while keeping terminators attached
  const rawSentences = clean
    .split(/(?<=[។.!?\n])\s*/u)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of rawSentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      // Split overly long sentence on commas or spaces
      const subParts = sentence.split(/(?<=[,、\s])/u);
      let subCurrent = '';
      for (const part of subParts) {
        if ((subCurrent + part).length > maxChars && subCurrent) {
          chunks.push(subCurrent.trim());
          subCurrent = part;
        } else {
          subCurrent += part;
        }
      }
      if (subCurrent.trim()) {
        chunks.push(subCurrent.trim());
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }
  return chunks;
}

async function normalizeKhmerScript(
  rawText: string,
  readingStyle: string = 'natural'
): Promise<{ normalizedScript: string; changesSummary: string }> {
  if (!clients) {
    throw new Error('GEMINI_API_KEY is not configured in the environment.');
  }

  const prompt = `You are a Khmer broadcast script editor preparing text for a Khmer-English bilingual Text-to-Speech voiceover engine.
Convert the input script into a clean, naturally spoken reading script while preserving the exact meaning:
1. Convert ALL Arabic numerals (e.g. 2026, 1,250, 15.5, 012 345 678), Khmer numerals (e.g. ២០២៦, ១៥០), currencies ($150, 5000៛, USD 25), percentages (25%), dates, and times into natural spoken Khmer words (e.g. 2026 -> ពីរពាន់ម្ភៃប្រាំមួយ, $150 -> មួយរយហាសិបដុល្លារ, 12.5% -> ដប់ពីរក្បៀសប្រាំភាគរយ). For phone numbers or serial codes, spell digits naturally in Khmer with spacing.
2. Keep English brand names, technical words, and English phrases (like "AI Studio", "PDF", "Pro", "Online") intact in standard English spelling so the voice speaks them smoothly as natural bilingual code-switching.
3. Preserve Khmer punctuation (។, ៗ) and add gentle comma/pause spacing where helpful for a ${readingStyle} voiceover delivery.
4. Do NOT translate Khmer into English or English phrases into Khmer—only convert numbers, symbols (%, $, +, &), and abbreviations into spoken Khmer words.
5. Return ONLY JSON matching the schema.

Input script:
${rawText}`;

  const response = await withRetry(() =>
    clients.ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            normalizedScript: {
              type: Type.STRING,
              description: 'The spoken-ready Khmer and bilingual script with numbers written out in spoken Khmer words.',
            },
            changesSummary: {
              type: Type.STRING,
              description: 'A brief 1-sentence plain English summary of the number/symbol conversions performed.',
            },
          },
          required: ['normalizedScript', 'changesSummary'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    normalizedScript?: string;
    changesSummary?: string;
  };

  return {
    normalizedScript: parsed.normalizedScript?.trim() || rawText.trim(),
    changesSummary: parsed.changesSummary?.trim() || 'Prepared script for spoken Khmer narration.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/script/normalize', async (req, res) => {
    try {
      if (!clients) {
        return res.status(500).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets.',
        });
      }

      const { text, readingStyle } = req.body as { text?: string; readingStyle?: string };
      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Please enter a script before normalizing.' });
      }

      const result = await normalizeKhmerScript(text, readingStyle || 'natural');
      return res.json(result);
    } catch (err) {
      const parsed = parseApiError(err);
      return res.status(parsed.status).json({ code: parsed.code, error: parsed.message });
    }
  });

  app.post('/api/voices/analyze', async (req, res) => {
    try {
      if (!clients) {
        return res.status(500).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets.',
        });
      }

      const { fileName, mimeType, audioBase64, clientMetrics } = req.body as {
        fileName?: string;
        mimeType?: string;
        audioBase64?: string;
        clientMetrics?: {
          durationSec?: number;
          sampleRate?: number;
          estimatedPitchHz?: number;
          rmsDb?: number;
        };
      };

      if (!audioBase64 || !mimeType) {
        return res.status(400).json({ error: 'Audio data and MIME type are required.' });
      }

      const normalizedMime =
        mimeType === 'audio/mpeg' || mimeType === 'audio/x-mpeg-3'
          ? 'audio/mp3'
          : mimeType === 'audio/x-wav' || mimeType === 'audio/wave'
          ? 'audio/wav'
          : mimeType;

      const metricsHint = clientMetrics
        ? `Measured acoustic metrics from reference file "${fileName || 'sample'}": duration ${clientMetrics.durationSec?.toFixed(1) ?? 'unknown'}s, estimated fundamental pitch ${clientMetrics.estimatedPitchHz ? `${Math.round(clientMetrics.estimatedPitchHz)} Hz` : 'unknown'}, sample rate ${clientMetrics.sampleRate ?? 'unknown'} Hz.`
        : '';

      const analysisPrompt = `Listen carefully to this uploaded voice reference audio and extract a detailed Voice Cloning Profile for Khmer & bilingual (Khmer + English) speech synthesis.
${metricsHint}

Analyze the speaker's actual vocal timbre, fundamental pitch, breathiness, chest/head resonance, articulation crispness, emotional warmth, speaking cadence, and accent.
Select the closest matching prebuilt voice anchor from ONLY these 5 options:
- "Puck": Lighter, energetic, youthful male / bright mid-tenor
- "Charon": Deep, grounded, authoritative baritone/bass male
- "Kore": Clear, articulate, balanced studio female
- "Fenrir": Warm, gravelly, textured mid-low narrator male
- "Zephyr": Smooth, airy, gentle warm female/neutral

Write a rich, specific "voiceStylePrompt" (2-3 sentences) that directs a Text-to-Speech voice designer to mirror this speaker's exact timbre, cadence, resonance, and natural Khmer-English pronunciation style.`;

      const response = await withRetry(() =>
        clients.ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: audioBase64,
                },
              },
              { text: analysisPrompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestedName: {
                  type: Type.STRING,
                  description: 'A clean 2-3 word human studio voice name (e.g., "Sokha Broadcast", "Dara Warm Baritone").',
                },
                anchorVoice: {
                  type: Type.STRING,
                  description: 'Must be exactly one of: Puck, Charon, Kore, Fenrir, Zephyr.',
                },
                genderRegister: {
                  type: Type.STRING,
                  description: 'Short vocal register label like "Warm Baritone" or "Clear Soprano".',
                },
                detectedLanguage: {
                  type: Type.STRING,
                  description: 'Detected spoken language in the clip, e.g. "Khmer", "English", "Khmer & English".',
                },
                speakingPace: {
                  type: Type.STRING,
                  description: 'Must be one of: Measured, Natural, Brisk.',
                },
                toneSummary: {
                  type: Type.STRING,
                  description: '3 concise traits separated by middle dots, e.g. "Warm chest resonance · Steady cadence · Crisp diction".',
                },
                transcriptSample: {
                  type: Type.STRING,
                  description: 'Brief transcription (up to 18 words) of what was spoken in the audio sample.',
                },
                voiceStylePrompt: {
                  type: Type.STRING,
                  description: 'Detailed voice design style directive capturing the uploaded speaker vocal DNA for Khmer & bilingual narration.',
                },
                recommendedEq: {
                  type: Type.STRING,
                  description: 'Must be one of: neutral, warm, broadcast.',
                },
                recommendedPitchShift: {
                  type: Type.INTEGER,
                  description: 'Subtle semitone adjustment between -2 and 2 (0 if anchor pitch already matches).',
                },
              },
              required: [
                'suggestedName',
                'anchorVoice',
                'genderRegister',
                'detectedLanguage',
                'speakingPace',
                'toneSummary',
                'transcriptSample',
                'voiceStylePrompt',
                'recommendedEq',
                'recommendedPitchShift',
              ],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const validAnchors = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const validPaces = ['Measured', 'Natural', 'Brisk'];
      const validEq = ['neutral', 'warm', 'broadcast'];

      return res.json({
        suggestedName: parsed.suggestedName || 'Cloned Voice',
        anchorVoice: validAnchors.includes(parsed.anchorVoice) ? parsed.anchorVoice : 'Kore',
        genderRegister: parsed.genderRegister || 'Studio Voice',
        detectedLanguage: parsed.detectedLanguage || 'Khmer',
        speakingPace: validPaces.includes(parsed.speakingPace) ? parsed.speakingPace : 'Natural',
        toneSummary: parsed.toneSummary || 'Balanced resonance · Natural cadence · Clear diction',
        transcriptSample: parsed.transcriptSample || '',
        voiceStylePrompt:
          parsed.voiceStylePrompt ||
          'Speak naturally in fluent Khmer with clear articulation and smooth bilingual English loanword transitions.',
        recommendedEq: validEq.includes(parsed.recommendedEq) ? parsed.recommendedEq : 'broadcast',
        recommendedPitchShift: Math.max(-2, Math.min(2, Number(parsed.recommendedPitchShift) || 0)),
      });
    } catch (err) {
      const parsed = parseApiError(err);
      return res.status(parsed.status).json({ code: parsed.code, error: parsed.message });
    }
  });

  app.post('/api/tts/generate', async (req, res) => {
    try {
      if (!clients) {
        return res.status(500).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is missing. Configure it in Settings > Secrets.',
        });
      }

      const {
        rawText,
        spokenText,
        autoNormalize = true,
        anchorVoice = 'Kore',
        stylePrompt = 'Clear, natural Khmer broadcast narration with crisp articulation and smooth English loanword pronunciation.',
        pace = 'Natural',
        modelMode = 'clone-studio',
      } = req.body as {
        rawText?: string;
        spokenText?: string;
        autoNormalize?: boolean;
        anchorVoice?: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
        stylePrompt?: string;
        pace?: 'Measured' | 'Natural' | 'Brisk';
        modelMode?: 'clone-studio' | 'fast-lite';
      };

      const sourceText = (spokenText || rawText || '').trim();
      if (!sourceText) {
        return res.status(400).json({ error: 'Please paste your Khmer or bilingual script first.' });
      }

      let finalSpokenScript = sourceText;
      let normalizationNote = '';

      if (autoNormalize && !spokenText?.trim()) {
        const norm = await normalizeKhmerScript(sourceText, pace.toLowerCase());
        finalSpokenScript = norm.normalizedScript;
        normalizationNote = norm.changesSummary;
      }

      const chunks = splitScriptIntoChunks(finalSpokenScript, 480);
      if (chunks.length === 0) {
        return res.status(400).json({ error: 'Script is empty after processing.' });
      }

      const ttsModel = modelMode === 'fast-lite' ? 'gemini-3.8-flash-lite-tts' : 'gemini-3.8-flash-tts';
      const paceInstruction =
        pace === 'Measured'
          ? 'Speak at a calm, unhurried, deliberate pace with clear pauses at Khmer punctuation.'
          : pace === 'Brisk'
          ? 'Speak at an energetic, lively, crisp pace without rushing syllables.'
          : 'Speak at a natural, fluent, conversational-studio pace.';

      const combinedStyle = `${stylePrompt} ${paceInstruction} Pronounce Khmer text fluently with authentic Cambodian intonation and smoothly integrate any English words or brand names.`;

      const wavBuffers: Buffer[] = [];

      for (const chunkText of chunks) {
        const ttsResponse = await withRetry(() =>
          clients.ttsAi.models.generateContent({
            model: ttsModel,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: chunkText,
                    speechMetadata: {
                      style: combinedStyle,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: anchorVoice,
                  },
                },
              },
            },
          })
        );

        const base64Part = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Part) {
          throw new Error('Speech engine returned an empty audio payload for one of the script segments.');
        }
        wavBuffers.push(Buffer.from(base64Part, 'base64'));
      }

      const finalWav = mergeWavBuffers(wavBuffers);
      return res.json({
        audioBase64: finalWav.toString('base64'),
        mimeType: 'audio/wav',
        spokenScript: finalSpokenScript,
        normalizationNote,
        chunkCount: chunks.length,
        byteLength: finalWav.length,
        modelUsed: ttsModel,
      });
    } catch (err) {
      const parsed = parseApiError(err);
      return res.status(parsed.status).json({ code: parsed.code, error: parsed.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Khmer Voice Studio server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Khmer Voice Studio server:', err);
  process.exit(1);
});
