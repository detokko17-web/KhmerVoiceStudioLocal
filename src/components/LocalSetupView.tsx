import React, { useState } from 'react';
import { Check, Copy, HardDrive, Terminal } from 'lucide-react';

export const LocalSetupView: React.FC = () => {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedCmd(id);
      setTimeout(() => setCopiedCmd(null), 1800);
    });
  };

  const installBlock = `npm install\ncp .env.example .env\n# Add your free GEMINI_API_KEY in .env\nnpm run dev`;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-slate-900">
          <HardDrive className="w-5 h-5 text-[#0F766E]" />
          <h2 className="text-lg font-semibold">How Your Local PC Studio Works</h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          All cloned MP3/WAV voice samples, extracted vocal DNA profiles, and generated WAV voiceover takes are stored directly inside your browser&apos;s IndexedDB vault on your PC. Nothing is shared publicly, and you can export studio-grade 24 kHz WAV files anytime with zero subscription cost.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-5 h-5 text-slate-700" />
            <h3 className="text-base font-semibold text-slate-900">Run Locally on Windows, macOS, or Linux for Free</h3>
          </div>
          <button
            type="button"
            onClick={() => copyText('install', installBlock)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {copiedCmd === 'install' ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCmd === 'install' ? 'Copied' : 'Copy Commands'}</span>
          </button>
        </div>

        <ol className="space-y-4 text-sm text-slate-700">
          <li>
            <span className="font-semibold text-slate-900">01. Install Node.js 22+</span> — Download the LTS installer from nodejs.org so the local Express + Vite studio server runs cleanly.
          </li>
          <li>
            <span className="font-semibold text-slate-900">02. Create a free Gemini API key</span> — Generate a free-tier API key in Google AI Studio and place it in your local <code className="font-mono-tabular text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env</code> file as <code className="font-mono-tabular text-xs bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code>.
          </li>
          <li>
            <span className="font-semibold text-slate-900">03. Start the studio on localhost</span> — Run the commands below in your project folder and open <code className="font-mono-tabular text-xs bg-slate-100 px-1.5 py-0.5 rounded">http://localhost:3000</code>.
          </li>
        </ol>

        <pre className="bg-[#0F172A] text-slate-100 rounded-lg p-4 text-xs font-mono-tabular overflow-x-auto leading-relaxed">
          {installBlock}
        </pre>

        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
          <div>
            <p className="font-semibold text-slate-900">Best Reference Audio</p>
            <p className="mt-1">10–30 seconds of clean speech in MP3 or WAV with minimal background music or echo.</p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">Khmer &amp; Numbers</p>
            <p className="mt-1">Paste Arabic or Khmer digits, currencies ($25, 5000៛), and percentages—auto-normalization reads them in Khmer.</p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">English Loanwords</p>
            <p className="mt-1">Mix English brand or tech terms right inside Khmer sentences for natural bilingual delivery.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
