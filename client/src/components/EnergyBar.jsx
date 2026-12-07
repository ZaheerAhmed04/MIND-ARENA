import React from 'react';
import { Zap } from 'lucide-react';

export function EnergyBar({ energy = 100, pulse, compact = false }) {
  const clamped = Math.max(0, Math.min(100, Number(energy) || 0));

  const barColor =
    clamped > 60
      ? 'from-cyan-400 via-sky-400 to-emerald-400'
      : clamped > 30
      ? 'from-amber-400 to-orange-500'
      : 'from-rose-500 to-red-600';

  const textColor =
    clamped > 60 ? 'text-cyan-300' : clamped > 30 ? 'text-amber-300' : 'text-rose-400';

  return (
    <div className="relative w-full">
      {!compact && (
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-slate-400 font-semibold">
            <Zap className={`w-3.5 h-3.5 ${textColor}`} />
            Survival Energy
          </div>
          <div className="relative flex items-center gap-2">
            {pulse && (
              <span
                key={pulse.key}
                className={`animate-float-delta font-mono-num text-xs font-bold px-1.5 py-0.5 rounded ${
                  pulse.delta > 0
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {pulse.delta > 0 ? `+${pulse.delta}` : pulse.delta} EP
              </span>
            )}
            <span className={`font-mono-num font-bold text-sm ${textColor}`}>
              {clamped} / 100 EP
            </span>
          </div>
        </div>
      )}

      <div
        className={`w-full ${
          compact ? 'h-2' : 'h-3.5'
        } rounded-full bg-slate-900/90 border border-white/10 overflow-hidden p-0.5`}
      >
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-500 ease-out`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
