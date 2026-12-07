import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Copy,
  Check,
  Crown,
  Users,
  Play,
  LogOut,
  UserX,
  SlidersHorizontal,
  CheckCircle2,
  Circle,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';
import { AvatarBadge } from '../components/AvatarBadge';

export function WaitingLobbyPage() {
  const { roomCode } = useParams();
  const { user } = useAuth();
  const {
    room,
    joinRoom,
    setReady,
    updateRoomSettings,
    kickPlayer,
    leaveRoom,
    startGame,
    syncRoomState,
  } = useArena();
  const navigate = useNavigate();

  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [editSettings, setEditSettings] = useState({
    roomName: '',
    maxPlayers: 6,
    visibility: 'public',
    difficulty: 'mixed',
    durationSeconds: 300,
  });

  useEffect(() => {
    let active = true;
    async function ensureJoined() {
      if (!user || !roomCode) return;
      if (room && room.roomCode === roomCode.toUpperCase()) return;
      try {
        const synced = await syncRoomState(roomCode);
        if (!synced?.room && active) {
          await joinRoom(roomCode, user.username);
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    ensureJoined();
    return () => {
      active = false;
    };
  }, [roomCode, user?.id]);

  useEffect(() => {
    if (room) {
      setEditSettings({
        roomName: room.roomName,
        maxPlayers: room.maxPlayers,
        visibility: room.visibility,
        difficulty: room.difficulty,
        durationSeconds: room.durationSeconds,
      });
      if (room.status === 'in_progress') {
        navigate(`/arena/${room.roomCode}`);
      }
    }
  }, [room]);

  const copyCode = async () => {
    if (!room) return;
    await navigator.clipboard.writeText(room.roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (error && !room) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="arena-card rounded-3xl p-8 space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
          <h2 className="font-display text-xl font-bold text-white">Unable to Enter Lobby</h2>
          <p className="text-sm text-rose-300">{error}</p>
          <button
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 rounded-xl bg-white/10 text-white font-semibold text-sm cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center text-slate-400">
        Connecting to battle lobby...
      </div>
    );
  }

  const isHost = room.hostUserId === user?.id;
  const me = room.players.find((p) => p.userId === user?.id);
  const canStart = isHost && room.players.length >= 2 && room.readyCount >= 2;

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await updateRoomSettings(editSettings);
      setShowSettings(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStart = async () => {
    setError('');
    try {
      await startGame();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 space-y-6">
      {/* Header Banner */}
      <div className="arena-card rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-cyan-400 font-semibold mb-1">
            <span>{room.visibility} Room</span>
            <span>•</span>
            <span className="capitalize">{room.difficulty} Difficulty</span>
            <span>•</span>
            <span>{Math.round(room.durationSeconds / 60)} Min</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{room.roomName}</h1>
          <div className="text-sm text-slate-400 mt-1 flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400" />
            Host: <span className="text-slate-200 font-medium">{room.hostName}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-cyan-400/35 flex items-center gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Room Code</div>
              <div className="font-mono-num text-xl font-bold text-cyan-300 tracking-widest">
                {room.roomCode}
              </div>
            </div>
            <button
              onClick={copyCode}
              className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 transition cursor-pointer"
              title="Copy Room Code"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {isHost && (
            <button
              onClick={() => setShowSettings(!showSettings)}
              className="px-4 py-3 rounded-xl bg-white/5 border border-white/15 text-slate-200 hover:bg-white/10 text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-purple-400" />
              Settings
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Host Settings Editor */}
      {isHost && showSettings && (
        <form onSubmit={handleSaveSettings} className="arena-card rounded-2xl p-6 space-y-4">
          <h3 className="font-display font-bold text-lg text-white">Update Room Settings</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Room Name</label>
              <input
                type="text"
                value={editSettings.roomName}
                onChange={(e) => setEditSettings({ ...editSettings, roomName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max Players</label>
              <input
                type="number"
                min={Math.max(2, room.players.length)}
                max={10}
                value={editSettings.maxPlayers}
                onChange={(e) => setEditSettings({ ...editSettings, maxPlayers: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Difficulty</label>
              <select
                value={editSettings.difficulty}
                onChange={(e) => setEditSettings({ ...editSettings, difficulty: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Visibility</label>
              <select
                value={editSettings.visibility}
                onChange={(e) => setEditSettings({ ...editSettings, visibility: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Joined Players Grid */}
      <div className="arena-card rounded-3xl p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display font-bold text-lg text-white">
              Joined Combatants ({room.players.length} / {room.maxPlayers})
            </h2>
          </div>
          <span className="font-mono-num text-xs px-3 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-400/25">
            {room.readyCount} Ready (min 2 to start)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {room.players.map((p) => {
            const isMe = p.userId === user?.id;
            return (
              <div
                key={p.userId}
                className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
                  p.isReady
                    ? 'bg-emerald-500/10 border-emerald-400/35'
                    : 'bg-slate-900/70 border-white/10'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge avatarId={p.avatarId} size="md" status={p.connectionStatus} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-white truncate">{p.displayName}</span>
                      {p.isHost && <Crown className="w-4 h-4 text-amber-400 shrink-0" title="Room Host" />}
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 font-semibold">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs mt-1">
                      {p.isReady ? (
                        <span className="text-emerald-300 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                        </span>
                      ) : (
                        <span className="text-slate-400 flex items-center gap-1">
                          <Circle className="w-3.5 h-3.5" /> Not Ready
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isHost && !isMe && (
                  <button
                    onClick={() => kickPlayer(p.userId)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    title={`Remove ${p.displayName}`}
                  >
                    <UserX className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Action Bar */}
        <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={leaveRoom}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 font-semibold text-sm transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Leave Room
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setReady(!me?.isReady)}
              className={`px-6 py-3 rounded-xl font-semibold text-sm transition cursor-pointer ${
                me?.isReady
                  ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30'
              }`}
            >
              {me?.isReady ? '✓ Ready (Click to Cancel)' : 'Mark as Ready'}
            </button>

            {isHost && (
              <button
                onClick={handleStart}
                disabled={!canStart}
                className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition ${
                  canStart
                    ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 shadow-lg shadow-cyan-500/25 cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Play className="w-4 h-4" />
                Start Match ({room.readyCount}/2+ Ready)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
