import React from 'react';

interface VolanteProps {
  dezenas: number[];
  winningDezenas?: number[];
  compact?: boolean;
}

export const Volante: React.FC<VolanteProps> = ({ dezenas, winningDezenas = [], compact = false }) => {
  const winningSet = new Set(winningDezenas);
  const dezenaSet = new Set(dezenas);

  const numbers = Array.from({ length: 60 }, (_, i) => i + 1);

  return (
    <div className={`grid grid-cols-10 gap-1 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800 ${compact ? 'max-w-xs' : 'max-w-md'} mx-auto`}>
      {numbers.map(n => {
        const isSelected = dezenaSet.has(n);
        const isHit = winningSet.has(n);

        let bgClass = "bg-slate-800/80 text-slate-400 border-slate-700/50";
        if (isSelected && isHit) {
          bgClass = "bg-emerald-500 text-white font-bold border-emerald-400 shadow-lg shadow-emerald-500/30 ring-2 ring-emerald-300";
        } else if (isSelected) {
          bgClass = "bg-amber-500 text-slate-950 font-bold border-amber-400 shadow-md shadow-amber-500/20";
        } else if (isHit) {
          bgClass = "bg-emerald-900/60 text-emerald-300 border-emerald-700 font-semibold";
        }

        const formattedNum = n < 10 ? `0${n}` : `${n}`;

        return (
          <div
            key={n}
            className={`aspect-square flex items-center justify-center text-xs rounded-lg transition-all duration-200 border ${bgClass}`}
            title={`Dezena ${formattedNum}`}
          >
            {formattedNum}
          </div>
        );
      })}
    </div>
  );
};
