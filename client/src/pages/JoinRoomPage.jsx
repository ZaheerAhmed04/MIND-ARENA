import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, ArrowRight, AlertCircle, Globe } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';

export function JoinRoomPage() {
  const { user } = useAuth();
  const { joinRoom } = useArena();
  const navigate = useNavigate();

  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState(user?.username || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleJoin = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const joined = await joinRoom(roomCode.trim().toUpperCase(), playerName);
      navigate(`/lobby/${joined.roomCode}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12 pb-24">
      <div className="arena-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-purple-400" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Join Room by Code</h1>
            <p className="text-sm text-slate-400">Enter a 6-character public or private room code.</p>
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Room Code
            </label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={10}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="e.g. MA7X9K"
              className="w-full px-4 py-3.5 rounded-xl bg-slate-900/90 border border-white/10 text-cyan-300 font-mono-num text-xl tracking-[0.25em] text-center uppercase focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Display Name in Match
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={24}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3.5 rounded-xl font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-lg shadow-cyan-500/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {busy ? 'Joining Room...' : 'Join Battle Lobby'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-white/10 text-center">
          <Link
            to="/rooms"
            className="inline-flex items-center gap-2 text-sm text-cyan-300 hover:text-cyan-200 font-medium"
          >
            <Globe className="w-4 h-4" />
            Or browse open Public Rooms →
          </Link>
        </div>
      </div>
    </div>
  );
}
