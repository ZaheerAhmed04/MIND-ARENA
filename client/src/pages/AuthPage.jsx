import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, Mail, Lock, Sparkles, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AVATAR_LIST } from '../utils/avatars';
import { isSupabaseAuthConfigured } from '../services/supabaseClient';

export function AuthPage() {
  const { loginGuest, registerEmail, loginEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('guest'); // 'guest' | 'login' | 'register'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatarId, setAvatarId] = useState('cyber-fox');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (tab === 'guest') {
        await loginGuest(username, avatarId);
      } else if (tab === 'login') {
        await loginEmail({ email, password });
      } else {
        await registerEmail({ email, password, username, avatarId });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12 pb-24">
      <div className="arena-card rounded-3xl p-6 sm:p-8">
        <div className="text-center mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mb-1">
            Enter MIND ARENA
          </h1>
          <p className="text-sm text-slate-400">
            Jump in instantly as a Guest or sign in to persist your global ranking.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/90 border border-white/10 mb-6">
          {[
            { id: 'guest', label: 'Guest Play' },
            { id: 'login', label: 'Sign In' },
            { id: 'register', label: 'Register' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError('');
              }}
              className={`py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-gradient-to-r from-cyan-500/25 to-purple-600/25 text-cyan-200 border border-cyan-400/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(tab === 'guest' || tab === 'register') && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Player Handle
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. QuantumAce"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          {(tab === 'login' || tab === 'register') && (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@mindarena.gg"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900/90 border border-white/10 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </>
          )}

          {(tab === 'guest' || tab === 'register') && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Select Combat Avatar
              </label>
              <div className="grid grid-cols-4 gap-2">
                {AVATAR_LIST.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarId(av.id)}
                    className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition cursor-pointer ${
                      avatarId === av.id
                        ? 'bg-cyan-500/15 border-cyan-400 shadow-lg shadow-cyan-500/15'
                        : 'bg-slate-900/70 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <span className="text-2xl">{av.glyph}</span>
                    <span className="text-[10px] text-slate-300 truncate w-full text-center">{av.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3.5 rounded-xl font-semibold bg-gradient-to-r from-cyan-500 to-purple-600 text-white hover:brightness-110 transition shadow-lg shadow-cyan-500/20 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {busy
              ? 'Authenticating...'
              : tab === 'guest'
              ? 'Launch as Guest'
              : tab === 'login'
              ? 'Sign In to Arena'
              : 'Create Account'}
          </button>
        </form>

        <div className="mt-5 pt-5 border-t border-white/10">
          <button
            type="button"
            onClick={handleGoogle}
            className="w-full py-3 rounded-xl bg-white/5 border border-white/15 hover:bg-white/10 text-slate-200 text-sm font-medium transition cursor-pointer"
          >
            Continue with Google {!isSupabaseAuthConfigured && '(Requires Supabase OAuth env)'}
          </button>
        </div>
      </div>
    </div>
  );
}
