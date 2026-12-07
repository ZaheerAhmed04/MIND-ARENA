import { getFirebaseServices } from './_lib/firebaseAdmin.js';
import {
  cleanAbandonedPublicRooms,
  createRoom,
  answerQuestion,
  finalizeMatch,
  getRoomSync,
  heartbeat,
  joinRoom,
  kickPlayer,
  leaveRoom,
  listPublicRooms,
  mutateRoom,
  setReady,
  startGame,
  updateRoomSettings,
} from './_lib/roomService.js';
import {
  ensureUserProfile,
  getGlobalLeaderboard,
  getMatchHistory,
  getMatchResults,
  getPlayerStats,
  saveCompletedMatch,
  updateUserProfile,
} from './_lib/firestoreService.js';
import { QUESTION_CATEGORIES, SEED_QUESTIONS } from '../server/src/data/questionBank.js';

function requestPath(request) {
  const rawUrl = request.originalUrl || request.url || '/';
  const pathname = new URL(rawUrl, 'http://localhost').pathname;
  return pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

function sendJson(response, status, value) {
  response.status(status).json(value);
}

function authHeader(request) {
  const value = request.headers.authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : null;
}

async function authenticate(request, auth) {
  const token = authHeader(request);
  if (!token) throw Object.assign(new Error('Authentication required.'), { status: 401 });
  try {
    return await auth.verifyIdToken(token);
  } catch {
    throw Object.assign(new Error('Your session expired. Please sign in again.'), { status: 401 });
  }
}

async function persistCompletedMatch(firestore, database, engine) {
  const match = await finalizeMatch(database, engine);
  if (match) await saveCompletedMatch(firestore, match);
}

async function currentRoomFor(database, uid) {
  const indexRef = database.ref(`userRoomIndex/${uid}`);
  const code = (await indexRef.get()).val();
  if (!code) return { room: null, match: null, myState: null };
  const result = await getRoomSync(database, uid, code);
  if (!result.room) {
    await indexRef.remove();
    return { room: null, match: null, myState: null };
  }
  if (result.engine?.game?.status === 'COMPLETED') {
    const { firestore } = getFirebaseServices();
    await persistCompletedMatch(firestore, database, result.engine);
  }
  delete result.engine;
  return result;
}

async function dispatch(request, response) {
  const segments = requestPath(request);
  const [resource, item, action] = segments;
  const method = request.method || 'GET';
  const body = request.body && typeof request.body === 'object' ? request.body : {};
  const { auth, database, firestore } = getFirebaseServices();

  if (resource === 'health' && method === 'GET') {
    return sendJson(response, 200, {
      ok: true,
      service: 'mind-arena-vercel-api',
      questionCount: SEED_QUESTIONS.length,
      firebaseProjectId: process.env.FIREBASE_PROJECT_ID || null,
    });
  }

  if (resource === 'rooms' && method === 'GET' && !item) {
    await cleanAbandonedPublicRooms(database);
    const url = new URL(request.originalUrl || request.url || '/', 'http://localhost');
    const rooms = await listPublicRooms(database, url.searchParams.get('search') || '');
    return sendJson(response, 200, { rooms });
  }

  if (resource === 'leaderboard' && method === 'GET') {
    const leaderboard = await getGlobalLeaderboard(firestore);
    return sendJson(response, 200, { leaderboard });
  }

  if (resource === 'questions' && item === 'summary' && method === 'GET') {
    const counts = {};
    for (const question of SEED_QUESTIONS) {
      const key = `${question.category}|${question.subcategory}|${question.difficulty}`;
      counts[key] = (counts[key] || 0) + 1;
    }
    return sendJson(response, 200, {
      categories: QUESTION_CATEGORIES,
      counts: Object.entries(counts).map(([key, count]) => {
        const [category, subcategory, difficulty] = key.split('|');
        return { category, subcategory, difficulty, count };
      }),
    });
  }

  const decoded = await authenticate(request, auth);

  if (resource === 'auth' && item === 'me' && method === 'GET') {
    const user = await ensureUserProfile(firestore, decoded);
    return sendJson(response, 200, { user });
  }
  if (resource === 'auth' && item === 'profile' && method === 'POST') {
    const user = await ensureUserProfile(firestore, decoded, body);
    const updated = await updateUserProfile(firestore, decoded.uid, {
      username: body.username,
      avatarId: body.avatarId,
    });
    return sendJson(response, 200, { user: updated || user });
  }
  if (resource === 'profile' && method === 'PATCH') {
    const updated = await updateUserProfile(firestore, decoded.uid, body);
    if (!updated) throw Object.assign(new Error('Profile not found.'), { status: 404 });
    return sendJson(response, 200, { user: updated });
  }
  if (resource === 'stats' && item === 'me' && method === 'GET') {
    const stats = await getPlayerStats(firestore, decoded.uid);
    if (!stats) throw Object.assign(new Error('Statistics not found.'), { status: 404 });
    return sendJson(response, 200, stats);
  }
  if (resource === 'history' && item === 'me' && method === 'GET') {
    const matches = await getMatchHistory(firestore, decoded.uid);
    return sendJson(response, 200, { matches });
  }
  if (resource === 'matches' && item && method === 'GET') {
    let match = await getMatchResults(firestore, decoded.uid, item);
    if (!match) {
      const code = (await database.ref(`userRoomIndex/${decoded.uid}`).get()).val();
      if (code) {
        const engine = (await database.ref(`gameEngine/${code}`).get()).val();
        if (engine?.game?.matchId === item && engine.game.status === 'COMPLETED') {
          await persistCompletedMatch(firestore, database, engine);
          match = await getMatchResults(firestore, decoded.uid, item);
        }
      }
    }
    if (!match) throw Object.assign(new Error('Match results not found.'), { status: 404 });
    return sendJson(response, 200, match);
  }
  if (resource === 'rooms' && item === 'me' && method === 'GET') {
    return sendJson(response, 200, await currentRoomFor(database, decoded.uid));
  }
  if (resource === 'rooms' && !item && method === 'POST') {
    const user = await ensureUserProfile(firestore, decoded);
    const created = await createRoom(database, user, body);
    return sendJson(response, 201, { room: created });
  }
  if (resource === 'rooms' && item && method === 'GET') {
    const sync = await getRoomSync(database, decoded.uid, item);
    if (sync.engine?.game?.status === 'COMPLETED') {
      await persistCompletedMatch(firestore, database, sync.engine);
    }
    delete sync.engine;
    return sendJson(response, 200, sync);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'join') {
    const user = await ensureUserProfile(firestore, decoded);
    const result = await joinRoom(database, user, item, body.playerName);
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'ready') {
    const room = await setReady(database, decoded.uid, item, body.isReady);
    return sendJson(response, 200, { room });
  }
  if (resource === 'rooms' && item && method === 'PATCH' && action === 'settings') {
    const room = await updateRoomSettings(database, decoded.uid, item, body.settings || {});
    return sendJson(response, 200, { room });
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'kick') {
    const result = await kickPlayer(database, decoded.uid, item, body.targetUserId);
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'leave') {
    const result = await leaveRoom(database, decoded.uid, item);
    if (result.engine?.game?.status === 'COMPLETED') {
      await persistCompletedMatch(firestore, database, result.engine);
    }
    delete result.engine;
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'start') {
    const result = await startGame(database, decoded.uid, item);
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'answer') {
    const result = await answerQuestion(
      database,
      decoded.uid,
      item,
      body.questionNumber,
      body.selectedIndex
    );
    if (result.completed) await persistCompletedMatch(firestore, database, result.engine);
    if (result.error) {
      return sendJson(response, 409, { error: result.error });
    }
    delete result.engine;
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'heartbeat') {
    const result = await heartbeat(database, decoded.uid, item);
    if (result.completed) await persistCompletedMatch(firestore, database, result.engine);
    delete result.engine;
    return sendJson(response, 200, result);
  }
  if (resource === 'rooms' && item && method === 'POST' && action === 'play-again') {
    const { engine } = await mutateRoom(database, item, (next) => {
      if (next.room.hostUserId !== decoded.uid) {
        return { abort: true, error: 'Only the Host can reset the room.' };
      }
      if (next.room.status !== 'COMPLETED') {
        return { abort: true, error: 'The current match has not finished yet.' };
      }
      next.room.status = 'WAITING';
      for (const player of Object.values(next.room.players)) player.isReady = false;
      next.game = null;
      return { ok: true };
    });
    return sendJson(response, 200, { room: engine ? (await getRoomSync(database, decoded.uid, item)).room : null });
  }

  return sendJson(response, 404, { error: 'API route not found.' });
}

export async function handleApiRequest(request, response) {
  try {
    if (request.method === 'OPTIONS') return response.status(204).end();
    await dispatch(request, response);
  } catch (error) {
    const status = Number(error.status) || (error.message?.includes('PERMISSION_DENIED') ? 403 : 500);
    if (status >= 500) console.error('[API] Request failed:', error);
    return sendJson(response, status, {
      error: status === 503
        ? error.message
        : status >= 500
          ? 'A server error occurred. Please try again.'
          : error.message,
    });
  }
}
