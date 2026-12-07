import React from 'react';
import { Crown, ShieldAlert, Activity } from 'lucide-react';
import { AvatarBadge } from './AvatarBadge';
import { EnergyBar } from './EnergyBar';

export function OpponentPanel({ leaderboard = [], currentUserId }) {
  const activeCount = leaderboard.filter((p) => p.status !== 'eliminated').length;

  return (
    <div className="arena-card rounded-2xl p-4 flex flex-col h-full">
      <div className="flex items-center justify-between mb-3 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <h3 className="font-display font-bold text-sm uppercase tracking-wider text-slate-100">
            Live Combatants
          </h3>
        </div>
        <span className="text-xs font-mono-num px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">
          {activeCount}/{leaderboard.length} Alive
        </span>
      </div>

      <div className="space-y-2.5 overflow-y-auto pr-0.5 flex-1">
        {leaderboard.map((p) => {
          const isMe = p.userId === currentUserId;
          const isEliminated = p.status === 'eliminated';
          const isDisconnected = p.status === 'disconnected';

          return (
            <div
              key={p.userId}
              className={`rounded-xl p-3 border transition-all ${
                isEliminated
                  ? 'bg-rose-950/20 border-rose-500/20 opacity-70'
                  : isMe
                  ? 'bg-cyan-500/10 border-cyan-400/40 shadow-lg shadow-cyan-500/5'
                  : 'bg-slate-900/60 border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-lg font-mono-num text-xs font-bold flex items-center justify-center shrink-0 ${
                      p.rank === 1
                        ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    #{p.rank}
                  </span>
                  <AvatarBadge avatarId={p.avatarId} size="sm" status={p.status} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-sm text-slate-100 truncate">
                        {p.displayName}
                      </span>
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/25 text-cyan-200 font-semibold">
                          YOU
                        </span>
                      )}
                      {p.rank === 1 && !isEliminated && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      Solved: {p.questionsSolved} ({p.correctAnswers}✓ / {p.incorrectAnswers}✗)
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono-num font-bold text-sm text-purple-300">{p.score} pts</div>
                  <div
                    className={`text-[10px] font-semibold uppercase tracking-wider ${
                      isEliminated
                        ? 'text-rose-400'
                        : isDisconnected
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {isEliminated ? 'Eliminated' : isDisconnected ? 'Reconnecting' : 'Active'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <EnergyBar energy={p.energy} compact />
                <span className="font-mono-num text-xs font-semibold text-slate-300 w-10 text-right">
                  {p.energy}%
                </span>
              </div>
            </div>
          );
        })}

        {leaderboard.length === 0 && (
          <div className="text-center py-8 text-slate-500 text-sm flex flex-col items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-slate-600" />
            Waiting for match telemetry...
          </div>
        )}
      </div>
    </div>
  );
}
