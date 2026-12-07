import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const AVATARS = [
  'cyber-fox',
  'neon-owl',
  'quantum-wolf',
  'pulse-dragon',
  'void-panther',
  'matrix-falcon',
  'nova-tiger',
  'apex-sentinel',
];

export function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production.');
  }
  return 'mind-arena-dev-jwt-secret-key';
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      isGuest: user.isGuest,
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    authProvider: user.authProvider,
    isGuest: user.isGuest,
    username: user.username,
    avatarId: user.avatarId,
    bio: user.bio,
    soundEnabled: user.soundEnabled,
    preferredDifficulty: user.preferredDifficulty,
    createdAt: user.createdAt,
  };
}

export function pickAvatar(avatarId) {
  return AVATARS.includes(avatarId) ? avatarId : AVATARS[crypto.randomInt(0, AVATARS.length)];
}

export const AVAILABLE_AVATARS = AVATARS;
