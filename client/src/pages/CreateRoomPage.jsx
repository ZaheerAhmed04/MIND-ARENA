import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlusCircle, Users, Shield, Gauge, Clock, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';

export function CreateRoomPage() {
  const { user } = useAuth();
  const { createRoom } = useArena();
  const navigate = useNavigate();

  const [roomName, setRoomName] = useState(`${user?.username || 'Arena'}'s Battle`);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [visibility, setVisibility] = useState('public');
  const [difficulty, setDifficulty] = useState(user?.preferredDifficulty || 'mixed');
  const [durationSeconds, setDurationSeconds] = useState(300);
  const [hostPlayerName, setHostPlayerName] = useState(user?.username || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const room = await createRoom({
        roomName,
        maxPlayers: Number(maxPlayers),
        visibility,
        difficulty,
        durationSeconds: Number(durationSeconds),
        hostPlayerName,
      });
      navigate(`/lobby/${room.roomCode}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 pb-24">
      <div className="arena-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center">
            <PlusCircle className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Create Battle Room</h1>
            <p className="text-sm text-slate-400">Configure match rules and invite competitors.</p>
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Room Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Quantum Showdown"
                className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Host Player Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={hostPlayerName}
                onChange={(e) => setHostPlayerName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                <Users className="w-3.5 h-3.5 text-cyan-400" /> Maximum Players ({maxPlayers})
              </label>
              <input
                type="range"
                min={2}
                max={10}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-mono-num mt-1">
                <span>2 Players</span>
                <span>10 Players</span>
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                <Shield className="w-3.5 h-3.5 text-purple-400" /> Room Visibility
              </label>
              <div className="grid grid-cols-2 gap-2">
                {['public', 'private'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVisibility(v)}
                    className={`py-2.5 rounded-xl text-sm font-semibold capitalize border transition cursor-pointer ${
                      visibility === v
                        ? 'bg-cyan-500/15 border-cyan-400 text-cyan-200'
                        : 'bg-slate-900/80 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                <Gauge className="w-3.5 h-3.5 text-amber-400" /> Question Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="mixed">Mixed (All Tiers)</option>
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-400" /> Game Duration
              </label>
              <select
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value={120}>2 Minutes (Blitz)</option>
                <option value={180}>3 Minutes (Standard)</option>
                <option value={300}>5 Minutes (Battle)</option>
                <option value={600}>10 Minutes (Endurance)</option>
                <option value={900}>15 Minutes (Marathon)</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3.5 rounded-xl font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-lg shadow-cyan-500/20 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Creating Room...' : 'Create Room & Enter Lobby'}
          </button>
        </form>
      </div>
    </div>
  );
}
