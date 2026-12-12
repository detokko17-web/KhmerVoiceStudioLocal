import React, { useRef } from 'react';

interface WaveformScrubberProps {
  peaks: number[];
  progress: number; // 0..1
  onSeek?: (ratio: number) => void;
  variant?: 'dark' | 'light';
  height?: number;
  disabled?: boolean;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({
  peaks,
  progress,
  onSeek,
  variant = 'dark',
  height = 48,
  disabled = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const safePeaks = peaks.length > 0 ? peaks : Array.from({ length: 64 }, (_, i) => 0.14 + Math.sin(i * 0.45) * 0.06);

  const handlePointer = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || !onSeek || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio);
  };

  return (
    <div
      ref={containerRef}
      onClick={handlePointer}
      role={onSeek ? 'slider' : undefined}
      aria-label={onSeek ? 'Audio waveform seek bar' : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      tabIndex={onSeek && !disabled ? 0 : undefined}
      onKeyDown={(e) => {
        if (!onSeek || disabled) return;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onSeek(Math.min(1, progress + 0.05));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onSeek(Math.max(0, progress - 0.05));
        }
      }}
      style={{ height }}
      className={`relative flex items-center gap-[2px] w-full select-none ${
        onSeek && !disabled ? 'cursor-pointer' : 'cursor-default'
      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded`}
    >
      {safePeaks.map((peak, idx) => {
        const barRatio = (idx + 0.5) / safePeaks.length;
        const isPlayed = barRatio <= progress;
        const barHeightPct = Math.max(12, Math.min(100, Math.round(peak * 100)));

        const colorClass =
          variant === 'dark'
            ? isPlayed
              ? 'bg-[#14B8A6]'
              : 'bg-slate-600/70'
            : isPlayed
            ? 'bg-[#0F766E]'
            : 'bg-slate-300';

        return (
          <div
            key={idx}
            className={`flex-1 rounded-[1px] transition-colors duration-75 ${colorClass}`}
            style={{ height: `${barHeightPct}%` }}
          />
        );
      })}
    </div>
  );
};
