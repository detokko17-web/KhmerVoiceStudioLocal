import React, { useMemo, useState } from 'react';
import { Download, FileText, Play, Search, Trash2 } from 'lucide-react';
import { GeneratedTake } from '../types';
import { formatDuration, renderMasteredWavBlob } from '../utils/audioLab';
import { getTakeAudioBlob } from '../utils/localVault';

interface TakeHistoryViewProps {
  takes: GeneratedTake[];
  activeTakeId: string | null;
  onLoadTakeToDeck: (take: GeneratedTake) => Promise<void>;
  onRestoreScript: (rawScript: string, spokenScript: string) => void;
  onDeleteTake: (takeId: string) => Promise<void>;
}

export const TakeHistoryView: React.FC<TakeHistoryViewProps> = ({
  takes,
  activeTakeId,
  onLoadTakeToDeck,
  onRestoreScript,
  onDeleteTake,
}) => {
  const [query, setQuery] = useState('');

  const filteredTakes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return takes;
    return takes.filter(
      (t) =>
        t.rawScript.toLowerCase().includes(q) ||
        t.voiceName.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q)
    );
  }, [takes, query]);

  const handleDownload = async (take: GeneratedTake) => {
    const blob = await getTakeAudioBlob(take.id);
    if (!blob) return;
    const mastered = await renderMasteredWavBlob(blob, take.eqPreset, take.playbackRate);
    const url = URL.createObjectURL(mastered);
    const link = document.createElement('a');
    const safeVoice = take.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.href = url;
    link.download = `khmer-voiceover-${safeVoice}-${take.id.slice(0, 6)}.wav`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Local Take Archive</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generated WAV voiceovers are stored locally in your browser database on this computer.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by script or voice..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#0F766E]"
          />
        </div>
      </div>

      {filteredTakes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {takes.length === 0 ? 'No voiceovers generated yet' : 'No takes match your search'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {takes.length === 0
              ? 'Generate your first Khmer voiceover in the Studio tab and it will appear here for instant replay or WAV download.'
              : 'Try clearing your search filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Script Excerpt</th>
                  <th className="py-3 px-4 whitespace-nowrap">Voice</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Duration</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Size</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Created</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredTakes.map((take) => {
                  const isActive = take.id === activeTakeId;
                  return (
                    <tr
                      key={take.id}
                      className={`transition-colors ${
                        isActive ? 'bg-[#0F766E]/[0.04]' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4 max-w-md">
                        <p className="font-khmer text-sm text-slate-900 line-clamp-1">{take.rawScript}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-slate-700">
                        {take.voiceName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {formatDuration(take.durationSec)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                        {(take.byteLength / 1024).toFixed(0)} KB
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                        {new Date(take.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onLoadTakeToDeck(take)}
                            title="Load into Master Audio Deck"
                            className="p-1.5 rounded-md text-slate-600 hover:text-[#0F766E] hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <Play className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRestoreScript(take.rawScript, take.spokenScript)}
                            title="Load script back into editor"
                            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload(take)}
                            title="Download WAV"
                            className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTake(take.id)}
                            title="Delete take"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
