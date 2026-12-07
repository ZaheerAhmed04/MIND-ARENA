import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import { apiRequest } from '../services/api';
import {
  auth,
  firebaseConfigError,
  googleProvider,
  isFirebaseConfigured,
} from '../services/firebase';

const AuthContext = createContext(null);
let anonymousSignInPromise;

function signInAsGuest() {
  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(auth).finally(() => {
      anonymousSignInPromise = null;
    });
  }
  return anonymousSignInPromise;
}

function firebaseSetupError() {
  return new Error(firebaseConfigError || 'Firebase is unavailable. Check the Firebase configuration and reload the app.');
}

async function loadProfile(firebaseUser, initialProfile) {
  const token = await firebaseUser.getIdToken();
  if (initialProfile) {
    await apiRequest('/api/auth/profile', {
      method: 'POST',
      body: initialProfile,
      token,
    });
  }
  const response = await apiRequest('/api/auth/me', { token });
  return { token, user: response.user };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState('');

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setStartupError(firebaseSetupError().message);
      setLoading(false);
      return undefined;
    }

    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      if (!firebaseUser) {
        try {
          await signInAsGuest();
        } catch (error) {
          if (active) {
            setStartupError(error.message || 'Unable to start a guest session.');
            setLoading(false);
          }
        }
        return;
      }

      try {
        const session = await loadProfile(firebaseUser);
        if (active) {
          setUser(session.user);
          setToken(session.token);
          setStartupError('');
        }
      } catch (error) {
        if (active) {
          setUser(null);
          setToken(null);
          setStartupError(error.message || 'Unable to load your Firebase profile.');
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loginGuest = async (username, avatarId) => {
    if (!auth) throw firebaseSetupError();
    let firebaseUser = auth.currentUser;
    if (firebaseUser && !firebaseUser.isAnonymous) {
      await signOut(auth);
      firebaseUser = null;
    }
    if (!firebaseUser) firebaseUser = (await signInAsGuest()).user;
    const session = await loadProfile(firebaseUser, { username, avatarId });
    setUser(session.user);
    setToken(session.token);
    return session.user;
  };

  const registerEmail = async ({ email, password, username, avatarId }) => {
    if (!auth) throw firebaseSetupError();
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateFirebaseProfile(credential.user, { displayName: username.trim() });
    const session = await loadProfile(credential.user, { username, avatarId });
    setUser(session.user);
    setToken(session.token);
    return session.user;
  };

  const loginEmail = async ({ email, password }) => {
    if (!auth) throw firebaseSetupError();
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    const session = await loadProfile(credential.user);
    setUser(session.user);
    setToken(session.token);
    return session.user;
  };

  const loginWithGoogle = async () => {
    if (!auth) throw firebaseSetupError();
    const credential = await signInWithPopup(auth, googleProvider);
    const session = await loadProfile(credential.user);
    setUser(session.user);
    setToken(session.token);
    return session.user;
  };

  const updateProfile = async (updates) => {
    if (!auth?.currentUser) throw new Error('Sign in before updating your profile.');
    const currentToken = await auth.currentUser.getIdToken();
    const response = await apiRequest('/api/profile', {
      method: 'PATCH',
      body: updates,
      token: currentToken,
    });
    if (updates.username) {
      await updateFirebaseProfile(auth.currentUser, { displayName: updates.username.trim() });
    }
    setUser(response.user);
    setToken(currentToken);
    return response.user;
  };

  const logout = async () => {
    if (!auth) return;
    await signOut(auth);
    setUser(null);
    setToken(null);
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
