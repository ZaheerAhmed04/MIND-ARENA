import React, { useEffect, useState } from 'react';
import { BarChart3, Trophy, Target, Clock, CheckCircle2, XCircle, Zap, Award } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';

export function StatsPage() {
  const { token } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    apiRequest('/api/stats/me', { token })
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 py-12 text-slate-400">Loading performance analytics...</div>;
  }

  if (!stats) {
    return <div className="max-w-6xl mx-auto px-4 py-12 text-slate-400">No statistics available yet.</div>;
  }

  const categories = ['Mathematics', 'Arithmetic Reasoning', 'Logical Reasoning'];
  const catData = categories.map((cat) => {
    const raw = stats.categoryStats?.[cat] || { attempted: 0, correct: 0, totalTimeMs: 0 };
    const accuracy = raw.attempted > 0 ? Math.round((raw.correct / raw.attempted) * 100) : 0;
    const avgSec = raw.attempted > 0 ? (raw.totalTimeMs / raw.attempted / 1000).toFixed(1) : '0.0';
    return { cat, attempted: raw.attempted, correct: raw.correct, accuracy, avgSec };
  });

  const recentReversed = [...(stats.recentMatches || [])].slice(0, 10).reverse();
  const maxScore = Math.max(50, ...recentReversed.map((m) => m.score));

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-24 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
          <BarChart3 className="w-7 h-7 text-cyan-400" />
          Personal Performance Dashboard
        </h1>
        <p className="text-sm text-slate-400">
          Track accuracy, speed, rating progression, and category mastery.
        </p>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Matches Played', value: stats.matchesPlayed, icon: Zap, color: 'text-cyan-400' },
          { label: 'Matches Won', value: stats.matchesWon, icon: Trophy, color: 'text-amber-400' },
          { label: 'Win Percentage', value: `${stats.winPercentage}%`, icon: Award, color: 'text-emerald-400' },
          { label: 'Current Ranking', value: stats.currentRanking ? `#${stats.currentRanking}` : '-', icon: Target, color: 'text-purple-400' },
          { label: 'Questions Attempted', value: stats.totalQuestionsAttempted, icon: BarChart3, color: 'text-sky-400' },
          { label: 'Correct Answers', value: stats.correctAnswers, icon: CheckCircle2, color: 'text-emerald-400' },
          { label: 'Incorrect Answers', value: stats.incorrectAnswers, icon: XCircle, color: 'text-rose-400' },
          {
            label: 'Avg Answering Time',
            value: `${(stats.averageAnsweringTimeMs / 1000).toFixed(1)}s`,
            icon: Clock,
            color: 'text-amber-300',
          },
          { label: 'Best Match Score', value: stats.bestScore, icon: Trophy, color: 'text-purple-300' },
          { label: 'Arena Rating', value: stats.rating, icon: Zap, color: 'text-cyan-300' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="arena-card rounded-2xl p-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] uppercase tracking-wider text-slate-400">{item.label}</span>
                <Icon className={`w-4 h-4 ${item.color}`} />
              </div>
              <div className="font-mono-num text-2xl font-bold text-white">{item.value}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Mastery Bar Chart */}
        <div className="arena-card rounded-3xl p-6">
          <h2 className="font-display font-bold text-lg text-white mb-1">
            Performance by Question Category
          </h2>
          <p className="text-xs text-slate-400 mb-5">Accuracy & average solving speed across disciplines</p>

          <div className="space-y-5">
            {catData.map((c) => (
              <div key={c.cat} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-200">{c.cat}</span>
                  <span className="font-mono-num text-xs text-slate-400">
                    {c.correct}/{c.attempted} correct ({c.accuracy}%) • {c.avgSec}s avg
                  </span>
                </div>
                <div className="h-3.5 w-full rounded-full bg-slate-900 border border-white/10 overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all duration-700"
                    style={{ width: `${c.accuracy}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Score Progression SVG Chart */}
        <div className="arena-card rounded-3xl p-6">
          <h2 className="font-display font-bold text-lg text-white mb-1">Recent Match Score Trend</h2>
          <p className="text-xs text-slate-400 mb-5">Scores from your last {recentReversed.length} battles</p>

          {recentReversed.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-sm text-slate-500">
              Complete matches to visualize your score trajectory.
            </div>
          ) : (
            <div className="h-48 flex items-end gap-2 pt-6 pb-2 border-b border-white/10">
              {recentReversed.map((m, idx) => {
                const heightPct = Math.max(8, Math.round((m.score / maxScore) * 100));
                return (
                  <div key={m.matchId || idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="font-mono-num text-[10px] text-cyan-300">{m.score}</span>
                    <div
                      className={`w-full max-w-[38px] rounded-t-lg transition-all ${
                        m.won
                          ? 'bg-gradient-to-t from-amber-500 to-cyan-400'
                          : 'bg-gradient-to-t from-purple-600/80 to-cyan-500/80'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`${m.roomName}: ${m.score} pts (Rank #${m.rank})`}
                    />
                    <span className="text-[10px] font-mono-num text-slate-500">#{m.rank}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
