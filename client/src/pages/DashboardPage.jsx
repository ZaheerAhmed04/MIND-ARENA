import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PlusCircle,
  KeyRound,
  Globe,
  Trophy,
  BarChart3,
  History,
  Zap,
  Target,
  Award,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { AvatarBadge } from '../components/AvatarBadge';

export function DashboardPage() {
  const { user, token } = useAuth();
  const [stats, setStats] = useState(null);
  const [publicRoomCount, setPublicRoomCount] = useState(0);

  useEffect(() => {
    if (!token) return;
    apiRequest('/api/stats/me', { token }).then(setStats).catch(() => {});
    apiRequest('/api/rooms').then((res) => setPublicRoomCount(res.rooms?.length || 0)).catch(() => {});
  }, [token]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 pb-24 space-y-8">
      {/* Welcome Banner */}
      <div className="arena-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <AvatarBadge avatarId={user?.avatarId} size="lg" status="active" />
          <div>
            <div className="text-xs uppercase tracking-widest text-cyan-400 font-semibold mb-1">
              Combatant Ready
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Welcome back, {user?.username}
            </h1>
            <p className="text-sm text-slate-400">
              Create a battle room, enter a private code, or challenge live public lobbies.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/create-room"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-lg shadow-cyan-500/20"
          >
            <PlusCircle className="w-4 h-4" />
            Create Room
          </Link>
          <Link
            to="/join-room"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-semibold bg-white/5 border border-cyan-400/30 text-cyan-200 hover:bg-cyan-500/10 transition"
          >
            <KeyRound className="w-4 h-4" />
            Join with Code
          </Link>
        </div>
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Link
          to="/create-room"
          className="arena-card rounded-2xl p-6 hover:border-cyan-400/40 transition group"
        >
          <PlusCircle className="w-8 h-8 text-cyan-400 mb-3 group-hover:scale-105 transition" />
          <h3 className="font-display font-bold text-lg text-white mb-1">Host a Battle Room</h3>
          <p className="text-sm text-slate-400">
            Configure 2–10 players, difficulty tier, visibility, and match duration.
          </p>
        </Link>

        <Link
          to="/rooms"
          className="arena-card rounded-2xl p-6 hover:border-purple-400/40 transition group"
        >
          <div className="flex items-center justify-between mb-3">
            <Globe className="w-8 h-8 text-purple-400 group-hover:scale-105 transition" />
            <span className="font-mono-num text-xs px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-400/25">
              {publicRoomCount} Live
            </span>
          </div>
          <h3 className="font-display font-bold text-lg text-white mb-1">Public Room Browser</h3>
          <p className="text-sm text-slate-400">
            Search open lobbies by room name and jump straight into active waiting rooms.
          </p>
        </Link>

        <Link
          to="/join-room"
          className="arena-card rounded-2xl p-6 hover:border-sky-400/40 transition group"
        >
          <KeyRound className="w-8 h-8 text-sky-400 mb-3 group-hover:scale-105 transition" />
          <h3 className="font-display font-bold text-lg text-white mb-1">Private Invitation Code</h3>
          <p className="text-sm text-slate-400">
            Have a 6-character room code from a friend? Enter it to join immediately.
          </p>
        </Link>
      </div>

      {/* Personal Telemetry Snapshot */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Arena Rating',
            value: stats?.rating ?? 1000,
            icon: Trophy,
            accent: 'text-amber-400',
          },
          {
            label: 'Matches Won',
            value: `${stats?.matchesWon ?? 0} / ${stats?.matchesPlayed ?? 0}`,
            icon: Award,
            accent: 'text-emerald-400',
          },
          {
            label: 'Win Rate',
            value: `${stats?.winPercentage ?? 0}%`,
            icon: Zap,
            accent: 'text-cyan-400',
          },
          {
            label: 'Best Score',
            value: stats?.bestScore ?? 0,
            icon: Target,
            accent: 'text-purple-400',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="arena-card rounded-2xl p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs uppercase tracking-wider text-slate-400">{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.accent}`} />
              </div>
              <div className="font-mono-num text-2xl font-bold text-white">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Secondary Nav */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          to="/stats"
          className="arena-card rounded-2xl p-5 flex items-center justify-between hover:border-cyan-400/35 transition"
        >
          <div className="flex items-center gap-3">
            <BarChart3 className="w-6 h-6 text-cyan-400" />
            <div>
              <div className="font-display font-bold text-white">Performance Analytics</div>
              <div className="text-xs text-slate-400">Category strengths, accuracy & speed charts</div>
            </div>
          </div>
          <span className="text-cyan-300 text-sm font-semibold">View →</span>
        </Link>

        <Link
          to="/history"
          className="arena-card rounded-2xl p-5 flex items-center justify-between hover:border-purple-400/35 transition"
        >
          <div className="flex items-center gap-3">
            <History className="w-6 h-6 text-purple-400" />
            <div>
              <div className="font-display font-bold text-white">Match History</div>
              <div className="text-xs text-slate-400">Review past battles, rankings & survival stats</div>
            </div>
          </div>
          <span className="text-purple-300 text-sm font-semibold">View →</span>
        </Link>
      </div>
    </div>
  );
}
