import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Timer,
  CheckCircle2,
  XCircle,
  Trophy,
  Skull,
  Sparkles,
  LogOut,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';
import { AvatarBadge } from '../components/AvatarBadge';
import { EnergyBar } from '../components/EnergyBar';
import { OpponentPanel } from '../components/OpponentPanel';

function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function GameArenaPage() {
  const { roomCode } = useParams();
  const { user } = useAuth();
  const {
    match,
    leaderboard,
    currentQuestion,
    questionNumber,
    questionStartedAtMs,
    serverTimeOffsetMs,
    myStats,
    lastAnswerFeedback,
    energyPulse,
    submitAnswer,
    leaveRoom,
    syncRoomState,
  } = useArena();
  const navigate = useNavigate();

  const [nowMs, setNowMs] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [showMobileOpponents, setShowMobileOpponents] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now() + serverTimeOffsetMs), 250);
    return () => clearInterval(id);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    if (!match && roomCode) {
      syncRoomState(roomCode).then((res) => {
        if (res?.room && res.room.status === 'waiting') {
          navigate(`/lobby/${res.room.roomCode}`);
        }
      });
    }
  }, [match, roomCode]);

  const matchRemainingSec = match?.endsAtMs ? Math.max(0, (match.endsAtMs - nowMs) / 1000) : 0;
  const questionElapsedSec = questionStartedAtMs ? Math.max(0, (nowMs - questionStartedAtMs) / 1000) : 0;
  const decayCycleProgress = ((questionElapsedSec % 5) / 5) * 100;

  const myLeaderboardEntry = leaderboard.find((p) => p.userId === user?.id);
  const myRank = myLeaderboardEntry?.rank || '-';
  const isEliminated = myStats.status === 'eliminated' || myStats.energy <= 0;

  const handleSelectOption = async (idx) => {
    if (submitting || isEliminated) return;
    setSubmitError('');
    setSubmitting(true);
    try {
      await submitAnswer(idx);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!match) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-slate-400">
        Synchronizing Arena State...
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6 pb-12 space-y-4">
      {/* Top Match Telemetry Bar */}
      <div className="arena-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AvatarBadge avatarId={user?.avatarId} size="md" status={myStats.status} />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-white text-base sm:text-lg">
                {user?.username}
              </span>
              <span className="text-xs font-mono-num px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
                Rank #{myRank}
              </span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  isEliminated
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {isEliminated ? 'ELIMINATED' : 'ACTIVE'}
              </span>
            </div>
            <div className="text-xs text-slate-400">
              {match.roomName} • <span className="capitalize">{match.difficulty}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:gap-6">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Score</div>
            <div className="font-mono-num font-bold text-lg text-purple-300 flex items-center gap-1">
              <Trophy className="w-4 h-4 text-amber-400" />
              {myStats.score}
            </div>
          </div>

          <div className="text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Solved</div>
            <div className="font-mono-num font-bold text-lg text-slate-100">
              {myStats.questionsSolved}
              <span className="text-xs text-slate-400 ml-1">
                ({myStats.correctAnswers}✓/{myStats.incorrectAnswers}✗)
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-slate-900/90 border border-cyan-500/25 text-center">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Match Clock</div>
            <div className="font-mono-num font-bold text-lg text-cyan-300">
              {formatClock(matchRemainingSec)}
            </div>
          </div>

          <button
            onClick={leaveRoom}
            className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
            title="Forfeit & Leave Match"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile Toggle for Opponents */}
      <div className="lg:hidden flex justify-end">
        <button
          onClick={() => setShowMobileOpponents(!showMobileOpponents)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-cyan-400/30 text-cyan-300 text-xs font-semibold cursor-pointer"
        >
          <Users className="w-4 h-4" />
          {showMobileOpponents ? 'Hide Live Opponents' : `View Live Opponents (${leaderboard.length})`}
        </button>
      </div>

      {/* Main Split Grid: Individual Dashboard (Left) + Live Opponent Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 space-y-4">
          {/* Energy Bar Card */}
          <div className="arena-card rounded-2xl p-5">
            <EnergyBar energy={myStats.energy} pulse={energyPulse} />
            <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
              <span>+5 EP correct • -5 EP wrong • -1 EP every 5s</span>
              <span className="font-mono-num text-cyan-300">
                Q-Timer: {questionElapsedSec.toFixed(1)}s
              </span>
            </div>
            {/* 5-Second Decay Tick Indicator */}
            {!isEliminated && (
              <div className="mt-2 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400/80 transition-all duration-200"
                  style={{ width: `${decayCycleProgress}%` }}
                />
              </div>
            )}
          </div>

          {/* Last Answer Feedback Strip */}
          {lastAnswerFeedback && (
            <div
              className={`rounded-2xl p-3.5 border flex items-start gap-3 text-sm ${
                lastAnswerFeedback.isCorrect
                  ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
              }`}
            >
              {lastAnswerFeedback.isCorrect ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <div className="font-semibold">
                  Q#{lastAnswerFeedback.questionNumber}:{' '}
                  {lastAnswerFeedback.isCorrect
                    ? `Correct! +${lastAnswerFeedback.scoreDelta} pts (${lastAnswerFeedback.energyDelta >= 0 ? `+${lastAnswerFeedback.energyDelta}` : lastAnswerFeedback.energyDelta} EP)`
                    : `Incorrect (${lastAnswerFeedback.energyDelta} EP)`}
                </div>
                {lastAnswerFeedback.explanation && (
                  <div className="text-xs opacity-85 mt-0.5">{lastAnswerFeedback.explanation}</div>
                )}
              </div>
            </div>
          )}

          {/* Question Card OR Eliminated Spectator Card */}
          {isEliminated ? (
            <div className="arena-card rounded-3xl p-8 sm:p-12 text-center space-y-4 border-rose-500/30">
              <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center mx-auto">
                <Skull className="w-9 h-9 text-rose-400" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white">Energy Depleted — Eliminated</h2>
              <p className="text-slate-400 max-w-md mx-auto text-sm">
                Your Energy Points reached 0. You can no longer submit answers, but you can spectate the
                surviving combatants in real time until the match concludes.
              </p>
              <div className="inline-flex items-center gap-6 px-6 py-3 rounded-2xl bg-slate-900/80 border border-white/10 text-sm">
                <div>
                  <div className="text-slate-500 text-xs">Final Score</div>
                  <div className="font-mono-num font-bold text-purple-300 text-lg">{myStats.score}</div>
                </div>
                <div>
                  <div className="text-slate-500 text-xs">Solved</div>
                  <div className="font-mono-num font-bold text-white text-lg">{myStats.questionsSolved}</div>
                </div>
                <div>
                  <div className="text-slate-500 text-xs">Accuracy</div>
                  <div className="font-mono-num font-bold text-cyan-300 text-lg">
                    {myStats.questionsSolved > 0
                      ? Math.round((myStats.correctAnswers / myStats.questionsSolved) * 100)
                      : 0}
                    %
                  </div>
                </div>
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="arena-card rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-bold px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                    Question #{questionNumber}
                  </span>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-400/30">
                    {currentQuestion.category} • {currentQuestion.subcategory}
                  </span>
                </div>
                <span className="text-xs uppercase font-bold tracking-wider px-2.5 py-1 rounded-lg bg-white/5 text-slate-300 border border-white/10">
                  {currentQuestion.difficulty}
                </span>
              </div>

              <h2 className="font-display text-xl sm:text-2xl font-semibold text-white leading-relaxed">
                {currentQuestion.questionText}
              </h2>

              {submitError && (
                <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg p-2.5">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {currentQuestion.options.map((opt, idx) => {
                  const letter = ['A', 'B', 'C', 'D'][idx];
                  return (
                    <button
                      key={`${questionNumber}-${idx}`}
                      disabled={submitting}
                      onClick={() => handleSelectOption(idx)}
                      className="group text-left p-4 rounded-2xl bg-slate-900/85 border border-white/10 hover:border-cyan-400/60 hover:bg-cyan-500/10 transition-all flex items-center gap-3.5 disabled:opacity-60 cursor-pointer"
                    >
                      <span className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 group-hover:bg-cyan-500 group-hover:text-slate-950 font-mono-num font-bold text-sm flex items-center justify-center shrink-0 transition">
                        {letter}
                      </span>
                      <span className="text-slate-100 font-medium text-base">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-white/5">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  Speed bonus awards up to +10 extra points!
                </span>
                <span className="flex items-center gap-1">
                  <Timer className="w-3.5 h-3.5" /> Server-validated
                </span>
              </div>
            </div>
          ) : (
            <div className="arena-card rounded-3xl p-10 text-center text-slate-400">
              Loading next question...
            </div>
          )}
        </div>

        {/* Live Opponent Performance Panel */}
        <div className={`lg:col-span-4 ${showMobileOpponents ? 'block' : 'hidden lg:block'}`}>
          <OpponentPanel leaderboard={leaderboard} currentUserId={user?.id} />
        </div>
      </div>
    </div>
  );
}
