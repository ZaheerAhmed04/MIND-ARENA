import React, { useEffect, useState } from 'react';
import { History, Trophy, ChevronDown, ChevronUp } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AvatarBadge } from '../components/AvatarBadge';

export function HistoryPage() {
  const { token, user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!token) return;
    apiRequest('/api/history/me', { token })
      .then((res) => setMatches(res.matches || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
          <History className="w-7 h-7 text-purple-400" />
          Match History
        </h1>
        <p className="text-sm text-slate-400">Detailed records of your previous arena battles.</p>
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Loading match records...</div>
      ) : matches.length === 0 ? (
        <div className="arena-card rounded-3xl p-12 text-center text-slate-400">
          No completed matches recorded yet. Join a room to start battling!
        </div>
      ) : (
        <div className="space-y-4">
          {matches.map((m) => {
            const expanded = expandedId === m.matchId;
            return (
              <div key={m.matchId} className="arena-card rounded-2xl p-5">
                <div
                  onClick={() => setExpandedId(expanded ? null : m.matchId)}
                  className="flex flex-wrap items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                          m.won
                            ? 'bg-amber-500/15 text-amber-300 border-amber-400/35'
                            : 'bg-slate-800 text-slate-300 border-white/10'
                        }`}
                      >
                        {m.won ? 'Victory' : `Rank #${m.myResult.rank}`}
                      </span>
                      <h3 className="font-display font-bold text-lg text-white">{m.roomName}</h3>
                      <span className="text-xs font-mono-num text-slate-500">({m.roomCode})</span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {new Date(m.endedAt || m.startedAt).toLocaleString()} •{' '}
                      <span className="capitalize">{m.difficulty}</span> • {m.participants.length} Players
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    <div className="text-right font-mono-num">
                      <div className="text-sm font-bold text-purple-300">{m.myResult.score} pts</div>
                      <div className="text-xs text-cyan-300">
                        {m.myResult.energy}% EP • {m.myResult.correctAnswers}/{m.myResult.questionsSolved} solved
                      </div>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-5 h-5 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="mt-4 pt-4 border-t border-white/10 space-y-2">
                    {m.participants.map((p) => (
                      <div
                        key={p.userId}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-sm ${
                          p.userId === user?.id ? 'bg-cyan-500/10' : 'bg-slate-900/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-num text-xs font-bold text-amber-300 w-6">#{p.rank}</span>
                          <AvatarBadge avatarId={p.avatarId} size="sm" />
                          <span className="text-white font-medium">{p.displayName}</span>
                          {p.rank === 1 && <Trophy className="w-3.5 h-3.5 text-amber-400" />}
                        </div>
                        <div className="font-mono-num text-xs text-slate-300 flex items-center gap-4">
                          <span>{p.energy}% EP</span>
                          <span>{p.correctAnswers}/{p.questionsSolved}</span>
                          <span className="font-bold text-purple-300">{p.score} pts</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
