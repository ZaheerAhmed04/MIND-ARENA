import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Trophy, RotateCcw, LayoutDashboard, Crown, Medal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';
import { AvatarBadge } from '../components/AvatarBadge';

export function ResultsPage() {
  const { user } = useAuth();
  const { matchResults, room, playAgain, leaveRoom, loadMatchResults } = useArena();
  const { matchId } = useParams();
  const navigate = useNavigate();
  const [resultsError, setResultsError] = useState('');
  const loadedMatchIdRef = useRef(null);

  useEffect(() => {
    if (matchResults || !matchId || loadedMatchIdRef.current === matchId) return;
    loadedMatchIdRef.current = matchId;
    loadMatchResults(matchId).catch((error) => {
      setResultsError(error.message || 'Could not load these match results.');
    });
  }, [matchId, matchResults]);

  if (!matchResults) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="arena-card rounded-3xl p-8 space-y-4">
          <h2 className="font-display text-xl font-bold text-white">No Active Match Results</h2>
          {resultsError && <p className="text-sm text-rose-300">{resultsError}</p>}
          <button
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold text-sm cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const { winner, rankings, endReason, roomName, roomCode } = matchResults;
  const isHost = room?.hostUserId === user?.id;
  const iWon = winner?.userId === user?.id;

  const handlePlayAgain = async () => {
    try {
      await playAgain();
    } catch {
      navigate(`/lobby/${roomCode}`);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 space-y-6">
      {/* Winner Spotlight */}
      <div className="arena-card rounded-3xl p-8 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-amber-500/10 via-transparent to-purple-600/10 pointer-events-none" />
        <div className="relative z-10 flex flex-col items-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-xs font-bold uppercase tracking-widest mb-4">
            <Crown className="w-4 h-4" />
            {endReason === 'last_survivor' ? 'Last Survivor Standing' : 'Time Expired — Top Ranked'}
          </div>

          {winner && (
            <>
              <AvatarBadge avatarId={winner.avatarId} size="xl" status={winner.status} />
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-4">
                {winner.displayName} Wins!
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                {iWon ? 'Victory! You dominated the arena.' : `Match completed in ${roomName} (${roomCode})`}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm">
                <div className="px-4 py-2 rounded-xl bg-slate-900/80 border border-white/10">
                  <span className="text-slate-400">Final Energy:</span>{' '}
                  <span className="font-mono-num font-bold text-cyan-300">{winner.energy}%</span>
                </div>
                <div className="px-4 py-2 rounded-xl bg-slate-900/80 border border-white/10">
                  <span className="text-slate-400">Score:</span>{' '}
                  <span className="font-mono-num font-bold text-purple-300">{winner.score} pts</span>
                </div>
                <div className="px-4 py-2 rounded-xl bg-slate-900/80 border border-white/10">
                  <span className="text-slate-400">Solved:</span>{' '}
                  <span className="font-mono-num font-bold text-emerald-300">
                    {winner.correctAnswers}/{winner.questionsSolved}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Final Standings Table */}
      <div className="arena-card rounded-3xl p-6 overflow-x-auto">
        <div className="flex items-center gap-2 mb-4">
          <Trophy className="w-5 h-5 text-amber-400" />
          <h2 className="font-display font-bold text-lg text-white">Final Match Standings</h2>
        </div>

        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
              <th className="py-3 px-3">Rank</th>
              <th className="py-3 px-3">Player</th>
              <th className="py-3 px-3 text-right">Energy</th>
              <th className="py-3 px-3 text-right">Score</th>
              <th className="py-3 px-3 text-right">Solved</th>
              <th className="py-3 px-3 text-right">Correct</th>
              <th className="py-3 px-3 text-right">Wrong</th>
              <th className="py-3 px-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-sm">
            {rankings.map((p) => {
              const isMe = p.userId === user?.id;
              return (
                <tr key={p.userId} className={isMe ? 'bg-cyan-500/10' : ''}>
                  <td className="py-3 px-3 font-mono-num font-bold text-amber-300">
                    {p.rank === 1 ? <Medal className="w-4 h-4 inline mr-1" /> : null}#{p.rank}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5">
                      <AvatarBadge avatarId={p.avatarId} size="sm" />
                      <span className="font-semibold text-white">{p.displayName}</span>
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/25 text-cyan-200">
                          YOU
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono-num text-cyan-300">{p.energy}%</td>
                  <td className="py-3 px-3 text-right font-mono-num font-bold text-purple-300">{p.score}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-slate-200">{p.questionsSolved}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-emerald-400">{p.correctAnswers}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-rose-400">{p.incorrectAnswers}</td>
                  <td className="py-3 px-3 text-right">
                    <span
                      className={`text-xs font-semibold uppercase ${
                        p.status === 'eliminated' ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Actions */}
        <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={leaveRoom}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/5 border border-white/15 text-slate-200 hover:bg-white/10 text-sm font-semibold cursor-pointer"
          >
            <LayoutDashboard className="w-4 h-4" />
            Return to Dashboard
          </button>

          <div className="flex items-center gap-3">
            {isHost ? (
              <button
                onClick={handlePlayAgain}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold text-sm hover:brightness-110 shadow-lg shadow-cyan-500/20 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again (Return to Lobby)
              </button>
            ) : (
              <span className="text-xs text-slate-400">
                Waiting for Host to click Play Again, or return to Dashboard.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
