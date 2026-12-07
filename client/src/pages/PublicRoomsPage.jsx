import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, RefreshCw, Users, PlusCircle, AlertCircle, Globe } from 'lucide-react';
import { onValue, ref } from 'firebase/database';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useArena } from '../context/ArenaContext';
import { database } from '../services/firebase';

export function PublicRoomsPage() {
  const { user } = useAuth();
  const { joinRoom } = useArena();
  const navigate = useNavigate();

  const [allRooms, setAllRooms] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joiningCode, setJoiningCode] = useState(null);

  const refreshRooms = async () => {
    setLoading(true);
    try {
      const response = await apiRequest('/api/rooms');
      setAllRooms(response.rooms || []);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Could not load public rooms.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshRooms();
    if (!database || !user) return undefined;
    setLoading(true);
    const stop = onValue(
      ref(database, 'publicRooms'),
      (snapshot) => {
        setAllRooms(Object.values(snapshot.val() || {}));
        setError('');
        setLoading(false);
      },
      (error) => {
        setError(error.message || 'Could not load public rooms.');
        setLoading(false);
      }
    );
    return stop;
  }, [user?.id]);

  const rooms = allRooms
    .filter((room) => room.status === 'waiting')
    .filter((room) => {
      const query = search.trim().toLowerCase();
      return !query || room.roomName.toLowerCase().includes(query) || room.roomCode.toLowerCase().includes(query);
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const handleJoin = async (roomCode) => {
    if (!user) {
      setError('Your guest session is starting. Please try joining again in a moment.');
      return;
    }
    setError('');
    setJoiningCode(roomCode);
    try {
      const joined = await joinRoom(roomCode, user.username);
      navigate(`/lobby/${joined.roomCode}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setJoiningCode(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
            <Globe className="w-7 h-7 text-cyan-400" />
            Public Room Browser
          </h1>
          <p className="text-sm text-slate-400">
            Discover active multiplayer arenas and join before matches start.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/join-room"
            className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
          >
            Enter Code
          </Link>
          <Link
            to="/create-room"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-sm font-semibold text-white hover:brightness-110 transition"
          >
            <PlusCircle className="w-4 h-4" />
            Create Room
          </Link>
        </div>
      </div>

      {/* Search Bar */}
      <form onSubmit={(event) => event.preventDefault()} className="flex gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
            placeholder="Search public rooms by Room Name or Code..."
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <button
          type="button"
          onClick={refreshRooms}
          className="px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          title="Refresh Rooms"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Room Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {rooms.map((r) => {
          const isWaiting = r.status === 'waiting';
          const isFull = r.playerCount >= r.maxPlayers;
          const canJoin = isWaiting && !isFull;

          return (
            <div key={r.id} className="arena-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <h3 className="font-display font-bold text-lg text-white leading-snug">{r.roomName}</h3>
                    <div className="text-xs text-slate-400">Host: {r.hostName}</div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full border ${
                      r.status === 'waiting'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                        : r.status === 'in_progress'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                        : 'bg-slate-700/40 text-slate-400 border-slate-600'
                    }`}
                  >
                    {r.status === 'waiting' ? 'Waiting' : r.status === 'in_progress' ? 'In Progress' : 'Completed'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 text-xs">
                  <div className="rounded-lg bg-slate-900/80 p-2 border border-white/5">
                    <div className="text-slate-500">Players</div>
                    <div className="font-mono-num font-bold text-slate-200 flex items-center gap-1 mt-0.5">
                      <Users className="w-3.5 h-3.5 text-cyan-400" />
                      {r.playerCount}/{r.maxPlayers}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 p-2 border border-white/5">
                    <div className="text-slate-500">Difficulty</div>
                    <div className="font-semibold text-purple-300 capitalize mt-0.5">{r.difficulty}</div>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 p-2 border border-white/5">
                    <div className="text-slate-500">Code</div>
                    <div className="font-mono-num font-bold text-cyan-300 mt-0.5">{r.roomCode}</div>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleJoin(r.roomCode)}
                disabled={!canJoin || joiningCode === r.roomCode}
                className={`w-full py-2.5 rounded-xl font-semibold text-sm transition ${
                  canJoin
                    ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 cursor-pointer'
                    : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                }`}
              >
                {joiningCode === r.roomCode
                  ? 'Joining...'
                  : !isWaiting
                  ? 'Match Started'
                  : isFull
                  ? 'Room Full'
                  : 'Join Battle'}
              </button>
            </div>
          );
        })}
      </div>

      {!loading && rooms.length === 0 && (
        <div className="arena-card rounded-2xl p-12 text-center">
          <p className="text-slate-400 mb-4">No public rooms matching your search right now.</p>
          <Link
            to="/create-room"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold text-sm"
          >
            <PlusCircle className="w-4 h-4" />
            Host the First Room
          </Link>
        </div>
      )}
    </div>
  );
}
