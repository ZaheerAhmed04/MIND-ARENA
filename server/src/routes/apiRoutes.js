import express from 'express';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import {
  AVAILABLE_AVATARS,
  hashPassword,
  pickAvatar,
  sanitizeUser,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from '../auth/authService.js';
import { QUESTION_CATEGORIES } from '../data/questionBank.js';

export function createApiRouter({ store, gameManager, enableRateLimit = true }) {
  const router = express.Router();

  const authLimiter = enableRateLimit
    ? rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false })
    : (req, res, next) => next();

  const requireAuth = async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) return res.status(401).json({ error: 'Authentication required.' });

      const payload = verifyAuthToken(token);
      const user = await store.getUserWithProfileById(payload.sub);
      if (!user) return res.status(401).json({ error: 'User account not found.' });

      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired session token.' });
    }
  };

  router.get('/health', async (req, res) => {
    const qStats = await store.getQuestionStats();
    const totalQuestions = qStats.reduce((sum, r) => sum + Number(r.count), 0);
    res.json({
      ok: true,
      service: 'mind-arena-server',
      totalQuestions,
      supabaseEnabled: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    });
  });

  // ---- Authentication ----
  router.post('/auth/guest', authLimiter, async (req, res) => {
    try {
      const rawName = String(req.body?.username || '').trim();
      if (rawName.length < 2 || rawName.length > 24) {
        return res.status(400).json({ error: 'Guest username must be 2–24 characters.' });
      }
      const avatarId = pickAvatar(req.body?.avatarId);
      const user = await store.createUser({
        authProvider: 'guest',
        isGuest: true,
        username: rawName,
        avatarId,
      });
      const token = signAuthToken(user);
      res.status(201).json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Failed to create guest session.' });
    }
  });

  router.post('/auth/register', authLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const username = String(req.body?.username || '').trim();
      const avatarId = pickAvatar(req.body?.avatarId);

      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (username.length < 2 || username.length > 24) {
        return res.status(400).json({ error: 'Username must be 2–24 characters.' });
      }

      const existing = await store.getUserByEmail(email);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const user = await store.createUser({
        email,
        passwordHash: hashPassword(password),
        authProvider: 'email',
        isGuest: false,
        username,
        avatarId,
      });
      const token = signAuthToken(user);
      res.status(201).json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Registration failed.' });
    }
  });

  router.post('/auth/login', authLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const user = await store.getUserByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = signAuthToken(user);
      res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Login failed.' });
    }
  });

  router.post('/auth/supabase-exchange', authLimiter, async (req, res) => {
    try {
      const accessToken = req.body?.accessToken;
      if (!accessToken || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
        return res.status(400).json({ error: 'Supabase Auth is not configured on this server.' });
      }
      const supa = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
      const { data, error } = await supa.auth.getUser(accessToken);
      if (error || !data?.user) {
        return res.status(401).json({ error: 'Invalid Supabase session token.' });
      }

      const email = data.user.email;
      let user = email ? await store.getUserByEmail(email) : null;
      if (!user) {
        const displayName =
          data.user.user_metadata?.full_name ||
          data.user.user_metadata?.name ||
          (email ? email.split('@')[0] : 'ArenaPlayer');
        user = await store.createUser({
          id: data.user.id,
          email,
          authProvider: data.user.app_metadata?.provider === 'google' ? 'google' : 'email',
          isGuest: false,
          username: String(displayName).slice(0, 24),
          avatarId: pickAvatar(),
        });
      }

      const token = signAuthToken(user);
      res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ error: err.message || 'OAuth exchange failed.' });
    }
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: sanitizeUser(req.user) });
  });

  router.patch('/profile', requireAuth, async (req, res) => {
    try {
      const { username, avatarId, bio, soundEnabled, preferredDifficulty } = req.body || {};
      if (username !== undefined) {
        const clean = String(username).trim();
        if (clean.length < 2 || clean.length > 24) {
          return res.status(400).json({ error: 'Username must be 2–24 characters.' });
        }
      }
      const updated = await store.updateProfile(req.user.id, {
        username: username !== undefined ? String(username).trim() : undefined,
        avatarId: avatarId !== undefined && AVAILABLE_AVATARS.includes(avatarId) ? avatarId : undefined,
        bio: bio !== undefined ? String(bio).slice(0, 160) : undefined,
        soundEnabled,
        preferredDifficulty: ['easy', 'medium', 'hard', 'mixed'].includes(preferredDifficulty)
          ? preferredDifficulty
          : undefined,
      });
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ---- Rooms ----
  router.get('/rooms', (req, res) => {
    const search = req.query.search || '';
    res.json({ rooms: gameManager.getPublicRooms(search) });
  });

  router.get('/rooms/:roomCode', requireAuth, (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = gameManager.rooms.get(code);
    if (!room) {
      return res.status(404).json({ error: 'Room not found or has expired.' });
    }
    res.json({ room: gameManager.serializeRoom(room) });
  });

  // ---- Stats, History & Leaderboard ----
  router.get('/stats/me', requireAuth, async (req, res) => {
    const stats = await store.getPlayerStats(req.user.id);
    if (!stats) return res.status(404).json({ error: 'Stats not found.' });
    res.json(stats);
  });

  router.get('/history/me', requireAuth, async (req, res) => {
    const history = await store.getMatchHistory(req.user.id, 30);
    res.json({ matches: history });
  });

  router.get('/leaderboard', async (req, res) => {
    const leaderboard = await store.getGlobalLeaderboard(50);
    res.json({ leaderboard });
  });

  router.get('/questions/summary', async (req, res) => {
    const counts = await store.getQuestionStats();
    res.json({
      categories: QUESTION_CATEGORIES,
      counts,
    });
  });

  return router;
}
