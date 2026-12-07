import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BrainCircuit,
  LayoutDashboard,
  Globe,
  Trophy,
  BarChart3,
  History,
  Settings,
  LogOut,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';
import { AvatarBadge } from './AvatarBadge';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Arena Hub', icon: LayoutDashboard },
  { to: '/rooms', label: 'Rooms', icon: Globe },
  { to: '/leaderboard', label: 'Rankings', icon: Trophy },
  { to: '/stats', label: 'Analytics', icon: BarChart3 },
  { to: '/history', label: 'History', icon: History },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const { connected, arenaNotice, clearNotice } = useArena();
  const location = useLocation();

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-cyan-500/15 bg-[#070913]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link to={user ? '/dashboard' : '/'} className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-purple-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <BrainCircuit className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-display font-bold tracking-wider text-lg bg-gradient-to-r from-cyan-300 via-sky-200 to-purple-300 bg-clip-text text-transparent">
                MIND ARENA
              </span>
            </div>
          </Link>

          {user && (
            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/30'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <div
                  className={`hidden sm:flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${
                    connected
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                  {connected ? 'Live' : 'Syncing'}
                </div>
                <Link
                  to="/profile"
                  className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-white/5 transition"
                >
                  <AvatarBadge avatarId={user.avatarId} size="sm" />
                  <div className="hidden sm:block text-left">
                    <div className="text-sm font-semibold text-slate-100 leading-tight">{user.username}</div>
                    <div className="text-[11px] text-slate-400">{user.isGuest ? 'Guest' : 'Verified'}</div>
                  </div>
                </Link>
                <Link
                  to="/profile"
                  className="p-2 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 transition sm:hidden"
                  aria-label="Profile & Settings"
                >
                  <Settings className="w-5 h-5" />
                </Link>
                {!user.isGuest && (
                  <button
                    onClick={logout}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    title="Sign Out"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/create-room"
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-lg shadow-cyan-500/20"
                >
                  Create Room
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {arenaNotice && (
        <div className="fixed top-20 right-4 z-50 max-w-sm arena-card px-4 py-3 rounded-xl border-cyan-400/40 flex items-center justify-between gap-3 shadow-2xl">
          <span className="text-sm text-cyan-100">{arenaNotice}</span>
          <button onClick={clearNotice} className="text-xs text-slate-400 hover:text-white cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      {user && !location.pathname.startsWith('/arena/') && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#090d1a]/95 border-t border-cyan-500/15 backdrop-blur-xl px-2 py-1.5 flex justify-around">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                  active ? 'text-cyan-300' : 'text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
