import { AVAILABLE_AVATARS } from '../../server/src/auth/authService.js';

const emptyStats = () => ({
  matchesPlayed: 0,
  matchesWon: 0,
  totalQuestionsAttempted: 0,
  correctAnswers: 0,
  incorrectAnswers: 0,
  totalSolveTimeMs: 0,
  bestScore: 0,
  totalScore: 0,
  categoryStats: {},
  updatedAt: new Date().toISOString(),
});

const emptyLeaderboard = (user) => ({
  userId: user.id,
  username: user.username,
  avatarId: user.avatarId,
  rating: 1000,
  matchesWon: 0,
  matchesPlayed: 0,
  bestScore: 0,
  winRate: 0,
  updatedAt: new Date().toISOString(),
});

function providerFromToken(decoded) {
  const provider = decoded.firebase?.sign_in_provider;
  if (provider === 'google.com') return 'google';
  if (provider === 'password') return 'email';
  return 'guest';
}

function userFromProfile(id, profile) {
  return {
    id,
    email: profile.email || null,
    authProvider: profile.authProvider || 'guest',
    isGuest: Boolean(profile.isGuest),
    username: profile.username || 'Player',
    avatarId: profile.avatarId || 'cyber-fox',
    bio: profile.bio || '',
    soundEnabled: profile.soundEnabled ?? true,
    preferredDifficulty: profile.preferredDifficulty || 'mixed',
    createdAt: profile.createdAt || new Date().toISOString(),
  };
}

export async function ensureUserProfile(firestore, decoded, initial = {}) {
  const uid = decoded.uid;
  const profileRef = firestore.collection('users').doc(uid);
  const now = new Date().toISOString();
  const profile = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(profileRef);
    if (snapshot.exists) return snapshot.data();
    const fallbackName = providerFromToken(decoded) === 'guest'
      ? `Player-${uid.slice(0, 6)}`
      : 'ArenaPlayer';
    const username = String(
      initial.username ||
      decoded.name ||
      decoded.email?.split('@')[0] ||
      fallbackName
    ).trim().slice(0, 24) || 'ArenaPlayer';
    const created = {
      uid,
      email: decoded.email || null,
      authProvider: providerFromToken(decoded),
      isGuest: providerFromToken(decoded) === 'guest',
      username,
      avatarId: AVAILABLE_AVATARS.includes(initial.avatarId) ? initial.avatarId : 'cyber-fox',
      photoURL: decoded.picture || null,
      bio: '',
      soundEnabled: true,
      preferredDifficulty: 'mixed',
      createdAt: now,
      updatedAt: now,
    };
    transaction.set(profileRef, created);
    return created;
  });

  const user = userFromProfile(uid, profile);
  const statsRef = firestore.collection('statistics').doc(uid);
  const leaderboardRef = firestore.collection('leaderboard').doc(uid);
  await Promise.all([
    statsRef.create(emptyStats()).catch((error) => {
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
    }),
    leaderboardRef.create(emptyLeaderboard(user)).catch((error) => {
      if (error.code !== 6 && error.code !== 'already-exists') throw error;
    }),
  ]);
  return user;
}

export async function updateUserProfile(firestore, userId, updates) {
  const profileRef = firestore.collection('users').doc(userId);
  const snapshot = await profileRef.get();
  if (!snapshot.exists) return null;
  const current = snapshot.data();
  const update = {};

  if (updates.username !== undefined) {
    const username = String(updates.username).trim();
    if (username.length < 2 || username.length > 24) {
      throw new Error('Display name must be between 2 and 24 characters.');
    }
    update.username = username;
  }
  if (updates.avatarId !== undefined && AVAILABLE_AVATARS.includes(updates.avatarId)) {
    update.avatarId = updates.avatarId;
  }
  if (updates.bio !== undefined) update.bio = String(updates.bio).slice(0, 160);
  if (typeof updates.soundEnabled === 'boolean') update.soundEnabled = updates.soundEnabled;
  if (['easy', 'medium', 'hard', 'mixed'].includes(updates.preferredDifficulty)) {
    update.preferredDifficulty = updates.preferredDifficulty;
  }
  update.updatedAt = new Date().toISOString();
  await profileRef.update(update);

  if (update.username || update.avatarId) {
    await firestore.collection('leaderboard').doc(userId).set(
      {
        ...(update.username ? { username: update.username } : {}),
        ...(update.avatarId ? { avatarId: update.avatarId } : {}),
        updatedAt: update.updatedAt,
      },
      { merge: true }
    );
  }
  return userFromProfile(userId, { ...current, ...update });
}

function mergeCategoryStats(current, increments) {
  const merged = structuredClone(current || {});
  for (const [category, values] of Object.entries(increments || {})) {
    const previous = merged[category] || { attempted: 0, correct: 0, totalTimeMs: 0 };
    merged[category] = {
      attempted: previous.attempted + values.attempted,
      correct: previous.correct + values.correct,
      totalTimeMs: previous.totalTimeMs + values.totalTimeMs,
    };
  }
  return merged;
}

export async function saveCompletedMatch(firestore, match) {
  if (!match?.matchId || !match.rankings?.length) return false;
  const matchRef = firestore.collection('matches').doc(match.matchId);
  const statRefs = match.rankings.map((player) => firestore.collection('statistics').doc(player.userId));
  const leaderboardRefs = match.rankings.map((player) => firestore.collection('leaderboard').doc(player.userId));
  const historyRefs = match.rankings.map((player) =>
    firestore.collection('users').doc(player.userId).collection('matches').doc(match.matchId)
  );

  return firestore.runTransaction(async (transaction) => {
    const matchSnapshot = await transaction.get(matchRef);
    if (matchSnapshot.exists && matchSnapshot.data().status === 'COMPLETED') return false;

    const documents = await Promise.all(
      [...statRefs, ...leaderboardRefs].map((reference) => transaction.get(reference))
    );
    const statsSnapshots = documents.slice(0, statRefs.length);
    const leaderboardSnapshots = documents.slice(statRefs.length);
    const winnerUserId = match.winner?.userId || null;
    const participants = match.rankings.map((player) => ({
      userId: player.userId,
      displayName: player.displayName,
      avatarId: player.avatarId,
      energy: player.energy,
      score: player.score,
      questionsSolved: player.questionsSolved,
      correctAnswers: player.correctAnswers,
      incorrectAnswers: player.incorrectAnswers,
      totalSolveTimeMs: player.totalSolveTimeMs,
      rank: player.rank,
      status: player.status,
    }));

    transaction.set(matchRef, {
      matchId: match.matchId,
      roomCode: match.roomCode,
      roomName: match.roomName,
      difficulty: match.difficulty,
      durationSeconds: match.durationSeconds,
      status: 'COMPLETED',
      winnerUserId,
      winner: match.winner,
      endReason: match.endReason,
      startedAt: match.startedAt,
      endedAt: match.endedAt,
      completedAt: match.endedAt,
      players: participants.map((player) => player.userId),
      finalScores: Object.fromEntries(participants.map((player) => [player.userId, player.score])),
      rankings: participants,
    });

    match.rankings.forEach((player, index) => {
      const currentStats = statsSnapshots[index].data() || emptyStats();
      const currentBoard = leaderboardSnapshots[index].data() || emptyLeaderboard({
        id: player.userId,
        username: player.displayName,
        avatarId: player.avatarId,
      });
      const isWinner = player.userId === winnerUserId;
      const matchesPlayed = currentBoard.matchesPlayed + 1;
      const matchesWon = currentBoard.matchesWon + (isWinner ? 1 : 0);
      const ratingDelta = isWinner
        ? 25 + Math.min(15, Math.floor(player.score / 50))
        : player.rank === 2
          ? 5
          : -8;
      const userMatch = {
        matchId: match.matchId,
        roomName: match.roomName,
        roomCode: match.roomCode,
        difficulty: match.difficulty,
        durationSeconds: match.durationSeconds,
        endReason: match.endReason,
        startedAt: match.startedAt,
        endedAt: match.endedAt,
        winnerUserId,
        won: isWinner,
        myResult: {
          rank: player.rank,
          score: player.score,
          energy: player.energy,
          questionsSolved: player.questionsSolved,
          correctAnswers: player.correctAnswers,
          incorrectAnswers: player.incorrectAnswers,
          status: player.status,
        },
        participants,
      };

      transaction.set(statRefs[index], {
        ...currentStats,
        matchesPlayed: currentStats.matchesPlayed + 1,
        matchesWon: currentStats.matchesWon + (isWinner ? 1 : 0),
        totalQuestionsAttempted: currentStats.totalQuestionsAttempted + player.questionsSolved,
        correctAnswers: currentStats.correctAnswers + player.correctAnswers,
        incorrectAnswers: currentStats.incorrectAnswers + player.incorrectAnswers,
        totalSolveTimeMs: currentStats.totalSolveTimeMs + player.totalSolveTimeMs,
        bestScore: Math.max(currentStats.bestScore, player.score),
        totalScore: currentStats.totalScore + player.score,
        categoryStats: mergeCategoryStats(
          currentStats.categoryStats,
          match.categoryBreakdownByUser?.[player.userId]
        ),
        updatedAt: match.endedAt,
      });
      transaction.set(leaderboardRefs[index], {
        ...currentBoard,
        userId: player.userId,
        username: player.displayName,
        avatarId: player.avatarId,
        rating: Math.max(100, currentBoard.rating + ratingDelta),
        matchesPlayed,
        matchesWon,
        bestScore: Math.max(currentBoard.bestScore, player.score),
        winRate: Number(((matchesWon / matchesPlayed) * 100).toFixed(2)),
        updatedAt: match.endedAt,
      });
      transaction.set(historyRefs[index], userMatch);
    });
    return true;
  });
}

export async function getPlayerStats(firestore, userId) {
  const [userSnapshot, statsSnapshot, leaderboardSnapshot, historySnapshot] = await Promise.all([
    firestore.collection('users').doc(userId).get(),
    firestore.collection('statistics').doc(userId).get(),
    firestore.collection('leaderboard').doc(userId).get(),
    firestore.collection('users').doc(userId).collection('matches')
      .orderBy('endedAt', 'desc').limit(20).get(),
  ]);
  if (!userSnapshot.exists || !statsSnapshot.exists) return null;
  const user = userFromProfile(userId, userSnapshot.data());
  const stats = statsSnapshot.data();
  const board = leaderboardSnapshot.data() || {};
  const recentMatches = historySnapshot.docs.map((document) => document.data());
  return {
    user: { id: user.id, username: user.username, avatarId: user.avatarId, isGuest: user.isGuest },
    ...stats,
    winPercentage: stats.matchesPlayed > 0
      ? Number(((stats.matchesWon / stats.matchesPlayed) * 100).toFixed(1))
      : 0,
    averageAnsweringTimeMs: stats.totalQuestionsAttempted > 0
      ? Math.round(stats.totalSolveTimeMs / stats.totalQuestionsAttempted)
      : 0,
    rating: board.rating ?? 1000,
    currentRanking: board.rating == null ? null : await getPlayerRank(firestore, board),
    recentMatches: recentMatches.map((match) => ({
      matchId: match.matchId,
      roomName: match.roomName,
      roomCode: match.roomCode,
      difficulty: match.difficulty,
      startedAt: match.startedAt,
      endedAt: match.endedAt,
      won: match.won,
      score: match.myResult.score,
      energy: match.myResult.energy,
      questionsSolved: match.myResult.questionsSolved,
      correctAnswers: match.myResult.correctAnswers,
      incorrectAnswers: match.myResult.incorrectAnswers,
      rank: match.myResult.rank,
      status: match.myResult.status,
    })),
  };
}

export async function getMatchHistory(firestore, userId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const snapshot = await firestore.collection('users').doc(userId).collection('matches')
    .orderBy('endedAt', 'desc').limit(safeLimit).get();
  return snapshot.docs.map((document) => document.data());
}

export async function getGlobalLeaderboard(firestore, limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const boardSnapshot = await firestore.collection('leaderboard').orderBy('rating', 'desc').limit(safeLimit).get();
  const entries = boardSnapshot.docs.map((document) => document.data()).sort(
    (a, b) => b.rating - a.rating || b.bestScore - a.bestScore || b.matchesWon - a.matchesWon
  );
  const stats = await Promise.all(
    entries.map((entry) => firestore.collection('statistics').doc(entry.userId).get())
  );
  return entries.map((entry, index) => {
    const playerStats = stats[index].data() || {};
    return {
      rank: index + 1,
      userId: entry.userId,
      username: entry.username,
      avatarId: entry.avatarId,
      rating: entry.rating,
      matchesWon: entry.matchesWon,
      matchesPlayed: entry.matchesPlayed,
      winRate: Number(entry.winRate || 0),
      bestScore: entry.bestScore || 0,
      accuracy: playerStats.totalQuestionsAttempted > 0
        ? Number(((playerStats.correctAnswers / playerStats.totalQuestionsAttempted) * 100).toFixed(1))
        : 0,
    };
  });
}

async function getPlayerRank(firestore, player) {
  const [higherRatings, sameRating] = await Promise.all([
    firestore.collection('leaderboard').where('rating', '>', player.rating).count().get(),
    firestore.collection('leaderboard').where('rating', '==', player.rating).get(),
  ]);
  const ties = sameRating.docs
    .map((document) => document.data())
    .sort((a, b) => b.bestScore - a.bestScore || b.matchesWon - a.matchesWon);
  const tieRank = ties.findIndex((entry) => entry.userId === player.userId);
  return higherRatings.data().count + (tieRank < 0 ? 1 : tieRank + 1);
}

export async function getMatchResults(firestore, userId, matchId) {
  const snapshot = await firestore.collection('matches').doc(matchId).get();
  if (!snapshot.exists) return null;
  const match = snapshot.data();
  if (!match.players?.includes(userId)) return null;
  return {
    matchId: match.matchId,
    roomCode: match.roomCode,
    roomName: match.roomName,
    endReason: match.endReason,
    endedAt: match.endedAt,
    winner: match.winner,
    rankings: match.rankings,
  };
}
