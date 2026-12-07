import React, { useEffect, useState } from 'react';
import { Trophy, RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AvatarBadge } from '../components/AvatarBadge';

export function LeaderboardPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchBoard = () => {
    setLoading(true);
    apiRequest('/api/leaderboard')
      .then((res) => setRows(res.leaderboard || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchBoard();
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-amber-400" />
            Global Arena Leaderboard
          </h1>
          <p className="text-sm text-slate-400">Top ranked combatants across all survival matches.</p>
        </div>
        <button
          onClick={fetchBoard}
          className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white cursor-pointer"
          title="Refresh Leaderboard"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="arena-card rounded-3xl p-4 sm:p-6 overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
              <th className="py-3 px-3">Rank</th>
              <th className="py-3 px-3">Player</th>
              <th className="py-3 px-3 text-right">Rating</th>
              <th className="py-3 px-3 text-right">Won / Played</th>
              <th className="py-3 px-3 text-right">Win %</th>
              <th className="py-3 px-3 text-right">Best Score</th>
              <th className="py-3 px-3 text-right">Accuracy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-sm">
            {rows.map((r) => {
              const isMe = r.userId === user?.id;
              return (
                <tr key={r.userId} className={isMe ? 'bg-cyan-500/10' : 'hover:bg-white/[0.02]'}>
                  <td className="py-3 px-3 font-mono-num font-bold text-amber-300">#{r.rank}</td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatarId={r.avatarId} size="sm" />
                      <span className="font-semibold text-white">{r.username}</span>
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200">
                          YOU
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num font-bold text-cyan-300">{r.rating}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-slate-300">
                    {r.matchesWon} / {r.matchesPlayed}
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-emerald-300">{r.winRate}%</td>
                  <td className="py-3 px-3 text-right font-mono-num text-purple-300">{r.bestScore}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-slate-300">{r.accuracy}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && rows.length === 0 && (
          <div className="py-10 text-center text-slate-500 text-sm">
            No ranked players yet. Complete a match to claim #1!
          </div>
        )}
      </div>
    </div>
  );
}
