import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import { disconnectSocket, getSocket } from '../services/socket';
import { isSupabaseAuthConfigured, supabaseClient } from '../services/supabaseClient';

const AuthContext = createContext(null);
let guestSessionPromise;

function createGuestSession() {
  if (!guestSessionPromise) {
    const username = `Player-${Math.random().toString(36).slice(2, 8)}`;
    guestSessionPromise = apiRequest('/api/auth/guest', {
      method: 'POST',
      body: { username },
    }).finally(() => {
      guestSessionPromise = null;
    });
  }
  return guestSessionPromise;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('mind_arena_token'));
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState('');

  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        if (token) {
          try {
            const res = await apiRequest('/api/auth/me', { token });
            if (active) {
              setUser(res.user);
              setStartupError('');
              getSocket(token);
            }
            return;
          } catch {
            localStorage.removeItem('mind_arena_token');
          }
        } else if (isSupabaseAuthConfigured) {
          try {
            const { data } = await supabaseClient.auth.getSession();
            const accessToken = data?.session?.access_token;
            if (accessToken) {
              const res = await apiRequest('/api/auth/supabase-exchange', {
                method: 'POST',
                body: { accessToken },
              });
              if (active) {
                localStorage.setItem('mind_arena_token', res.token);
                setToken(res.token);
                setUser(res.user);
                setStartupError('');
                getSocket(res.token);
              }
              return;
            }
          } catch {
            // Fall back to an anonymous guest session if an OAuth session is stale.
          }
        }

        const res = await createGuestSession();
        if (active) {
          localStorage.setItem('mind_arena_token', res.token);
          setToken(res.token);
          setUser(res.user);
          setStartupError('');
          getSocket(res.token);
        }
      } catch (err) {
        if (active) {
          setUser(null);
          setStartupError(err.message || 'Unable to start guest play.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [token]);

  const setSession = (nextToken, nextUser) => {
    localStorage.setItem('mind_arena_token', nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setStartupError('');
    getSocket(nextToken);
  };

  const loginGuest = async (username, avatarId) => {
    const res = await apiRequest('/api/auth/guest', {
      method: 'POST',
      body: { username, avatarId },
    });
    setSession(res.token, res.user);
    return res.user;
  };

  const registerEmail = async ({ email, password, username, avatarId }) => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, password, username, avatarId },
    });
    setSession(res.token, res.user);
    return res.user;
  };

  const loginEmail = async ({ email, password }) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setSession(res.token, res.user);
    return res.user;
  };

  const loginWithGoogle = async () => {
    if (!isSupabaseAuthConfigured) {
      throw new Error('Google Login requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to be configured.');
    }
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth` },
    });
    if (error) throw error;
  };

  const updateProfile = async (updates) => {
    const res = await apiRequest('/api/profile', {
      method: 'PATCH',
      body: updates,
      token,
    });
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    localStorage.removeItem('mind_arena_token');
    disconnectSocket();
    if (isSupabaseAuthConfigured) {
      await supabaseClient.auth.signOut().catch(() => {});
    }
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        startupError,
        loginGuest,
        registerEmail,
        loginEmail,
        loginWithGoogle,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
