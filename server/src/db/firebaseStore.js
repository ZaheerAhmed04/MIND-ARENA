import crypto from 'node:crypto';
import { SEED_QUESTIONS } from '../data/questionBank.js';

const asObject = (value) => (value && typeof value === 'object' ? value : {});
const emailKey = (email) => Buffer.from(email.trim().toLowerCase()).toString('base64url');

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export class FirebaseStore {
  constructor(database) {
    this.database = database;
    this.ready = this.seedQuestions();
  }

  async seedQuestions() {
    const questions = Object.fromEntries(
      SEED_QUESTIONS.map((question) => {
        const id = crypto.randomUUID();
        return [
          id,
          {
            id,
            category: question.category,
            subcategory: question.subcategory,
            difficulty: question.difficulty,
            questionText: question.questionText,
            options: question.options,
            correctIndex: question.correctIndex,
            explanation: question.explanation || '',
          },
        ];
      })
    );

    await this.database.ref('questions').transaction(
      (current) => current || questions,
      undefined,
      false
    );
  }

  async createUser({
    id,
    email = null,
    passwordHash = null,
    authProvider = 'guest',
    isGuest = true,
    username,
    avatarId = 'cyber-fox',
  }) {
    await this.ready;
    const userId = id || crypto.randomUUID();
    const now = new Date().toISOString();
    const user = {
      id: userId,
      email,
      passwordHash,
      authProvider,
      isGuest,
      createdAt: now,
      updatedAt: now,
    };

    const updates = {
      [`users/${userId}`]: user,
      [`profiles/${userId}`]: {
        username,
        avatarId,
        bio: '',
        soundEnabled: true,
        preferredDifficulty: 'mixed',
        createdAt: now,
        updatedAt: now,
      },
      [`statistics/${userId}`]: {
        matchesPlayed: 0,
        matchesWon: 0,
        totalQuestionsAttempted: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        totalSolveTimeMs: 0,
        bestScore: 0,
        totalScore: 0,
        categoryStats: {},
        updatedAt: now,
      },
      [`leaderboard/${userId}`]: {
        userId,
        username,
        avatarId,
        rating: 1000,
        matchesWon: 0,
        matchesPlayed: 0,
        bestScore: 0,
        winRate: 0,
        rankPosition: 1,
        updatedAt: now,
      },
    };

    if (email) {
      const emailRef = this.database.ref(`emailIndex/${emailKey(email)}`);
      const reservation = await emailRef.transaction(
        (existingId) => (existingId == null ? userId : undefined),
        undefined,
        false
      );
      if (!reservation.committed) {
        throw new Error('An account with this email already exists.');
      }
      updates[`emailIndex/${emailKey(email)}`] = userId;
    }

    try {
      await this.database.ref().update(updates);
    } catch (error) {
      if (email) {
        await this.database.ref(`emailIndex/${emailKey(email)}`).transaction(
          (existingId) => (existingId === userId ? null : existingId),
          undefined,
          false
        );
      }
      throw error;
    }

    return this.getUserWithProfileById(userId);
  }

  async getUserByEmail(email) {
    await this.ready;
    const id = (await this.database.ref(`emailIndex/${emailKey(email)}`).get()).val();
    return id ? this.getUserWithProfileById(id) : null;
  }

  async getUserWithProfileById(userId) {
    await this.ready;
    const [userSnapshot, profileSnapshot] = await Promise.all([
      this.database.ref(`users/${userId}`).get(),
      this.database.ref(`profiles/${userId}`).get(),
    ]);
    const user = userSnapshot.val();
    if (!user) return null;

    const profile = asObject(profileSnapshot.val());
    return {
      id: user.id,
      email: user.email || null,
      passwordHash: user.passwordHash || null,
      authProvider: user.authProvider || 'guest',
      isGuest: Boolean(user.isGuest),
      username: profile.username || 'Player',
      avatarId: profile.avatarId || 'cyber-fox',
      bio: profile.bio || '',
      soundEnabled: profile.soundEnabled ?? true,
      preferredDifficulty: profile.preferredDifficulty || 'mixed',
      createdAt: user.createdAt,
    };
  }

  async updateProfile(userId, { username, avatarId, bio, soundEnabled, preferredDifficulty }) {
    await this.ready;
    const [user, profileSnapshot] = await Promise.all([
      this.getUserWithProfileById(userId),
      this.database.ref(`profiles/${userId}`).get(),
    ]);
    if (!user) return null;

    const currentProfile = asObject(profileSnapshot.val());
    const updatedAt = new Date().toISOString();
    const profile = {
      ...currentProfile,
      username: username ?? user.username,
      avatarId: avatarId ?? user.avatarId,
      bio: bio ?? user.bio,
      soundEnabled: soundEnabled ?? user.soundEnabled,
      preferredDifficulty: preferredDifficulty ?? user.preferredDifficulty,
      updatedAt,
    };
    const updates = { [`profiles/${userId}`]: profile };

    if (username !== undefined || avatarId !== undefined) {
      const leaderboard = asObject(
        (await this.database.ref(`leaderboard/${userId}`).get()).val()
      );
      updates[`leaderboard/${userId}`] = {
        ...leaderboard,
        username: profile.username,
        avatarId: profile.avatarId,
        updatedAt,
      };
    }

    await this.database.ref().update(updates);
    return this.getUserWithProfileById(userId);
  }

  async getQuestionsForMatch(difficulty = 'mixed', limit = 60) {
    await this.ready;
    const snapshot = await this.database.ref('questions').get();
    const questions = Object.values(asObject(snapshot.val()));
    let selected = difficulty === 'mixed'
      ? questions
      : questions.filter((question) => question.difficulty === difficulty);

    selected = shuffle(selected);
    if (selected.length < limit && difficulty !== 'mixed') {
      const additional = shuffle(
        questions.filter((question) => question.difficulty !== difficulty)
      ).slice(0, limit - selected.length);
      selected = [...selected, ...additional];
    }

    return selected.slice(0, limit);
  }

  async getQuestionStats() {
    await this.ready;
    const snapshot = await this.database.ref('questions').get();
    const counts = new Map();
    for (const question of Object.values(asObject(snapshot.val()))) {
      const key = `${question.category}|${question.subcategory}|${question.difficulty}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    return Array.from(counts.entries()).map(([key, count]) => {
      const [category, subcategory, difficulty] = key.split('|');
      return { category, subcategory, difficulty, count };
    });
  }

  async upsertRoom(room) {
    await this.ready;
    const now = new Date().toISOString();
    await this.database.ref(`rooms/${room.id}`).update({
      id: room.id,
      roomCode: room.roomCode,
      roomName: room.roomName,
      hostUserId: room.hostUserId,
      maxPlayers: room.maxPlayers,
      visibility: room.visibility,
      difficulty: room.difficulty,
      durationSeconds: room.durationSeconds,
      status: room.status,
      createdAt: room.createdAt || now,
      updatedAt: now,
    });
  }

  async syncRoomPlayers(roomId, players) {
    await this.ready;
    const roomPlayers = Object.fromEntries(
      players.map((player) => [
        player.userId,
        {
          userId: player.userId,
          displayName: player.displayName,
          avatarId: player.avatarId || 'cyber-fox',
          isHost: Boolean(player.isHost),
          isReady: Boolean(player.isReady),
          connectionStatus: player.connectionStatus || 'connected',
          joinedAt: player.joinedAt || new Date().toISOString(),
        },
      ])
    );
    await this.database.ref(`roomPlayers/${roomId}`).set(roomPlayers);
  }

  async createMatch(match) {
    await this.ready;
    const updates = {
      [`matches/${match.id}`]: {
        id: match.id,
        roomId: match.roomId,
        roomCode: match.roomCode,
        roomName: match.roomName,
        difficulty: match.difficulty,
        durationSeconds: match.durationSeconds,
        status: 'in_progress',
        winnerUserId: null,
        endReason: null,
        startedAt: match.startedAt,
        endedAt: null,
      },
    };

    for (const player of match.players) {
      updates[`matchPlayers/${match.id}/${player.userId}`] = {
        userId: player.userId,
        displayName: player.displayName,
        avatarId: player.avatarId || 'cyber-fox',
        energy: 100,
        score: 0,
        questionsSolved: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        totalSolveTimeMs: 0,
        rankPosition: 1,
        status: 'active',
        eliminatedAt: null,
      };
    }

    await this.database.ref().update(updates);
  }

  async recordAnswer(answer) {
    await this.ready;
    const answerRef = this.database.ref(
      `answers/${answer.matchId}/${answer.userId}/${answer.questionNumber}`
    );
    await answerRef.transaction(
      (existing) =>
        existing || {
          matchId: answer.matchId,
          userId: answer.userId,
          questionId: answer.questionId,
          category: answer.category,
          subcategory: answer.subcategory,
          questionNumber: answer.questionNumber,
          selectedIndex: answer.selectedIndex,
          isCorrect: answer.isCorrect,
          timeTakenMs: answer.timeTakenMs,
          energyDelta: answer.energyDelta,
          scoreDelta: answer.scoreDelta,
          answeredAt: new Date().toISOString(),
        },
      undefined,
      false
    );
  }

  async finalizeMatch({
    matchId,
    winnerUserId,
    endReason,
    endedAt,
    rankings,
    categoryBreakdownByUser,
  }) {
    await this.ready;
    const matchRef = this.database.ref(`matches/${matchId}`);
    const match = (await matchRef.get()).val();
    if (!match) throw new Error(`Match ${matchId} was not found in Firebase.`);

    const participants = rankings.map((player) => ({
      userId: player.userId,
      displayName: player.displayName,
      avatarId: player.avatarId,
      energy: player.energy,
      score: player.score,
      questionsSolved: player.questionsSolved,
      correctAnswers: player.correctAnswers,
      incorrectAnswers: player.incorrectAnswers,
      rank: player.rank,
      status: player.status,
    }));
    const updates = {
      [`matches/${matchId}`]: {
        ...match,
        status: 'completed',
        winnerUserId,
        endReason,
        endedAt,
      },
    };

    for (const player of rankings) {
      updates[`matchPlayers/${matchId}/${player.userId}`] = {
        userId: player.userId,
        displayName: player.displayName,
        avatarId: player.avatarId,
        energy: player.energy,
        score: player.score,
        questionsSolved: player.questionsSolved,
        correctAnswers: player.correctAnswers,
        incorrectAnswers: player.incorrectAnswers,
        totalSolveTimeMs: player.totalSolveTimeMs,
        rankPosition: player.rank,
        status: player.status,
        eliminatedAt: player.eliminatedAt,
      };
      updates[`history/${player.userId}/${matchId}`] = {
        matchId,
        roomName: match.roomName,
        roomCode: match.roomCode,
        difficulty: match.difficulty,
        durationSeconds: match.durationSeconds,
        endReason,
        startedAt: match.startedAt,
        endedAt,
        winnerUserId,
        won: player.userId === winnerUserId,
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
    }
    await this.database.ref().update(updates);

    for (const player of rankings) {
      const isWinner = player.userId === winnerUserId;
      const statisticsRef = this.database.ref(`statistics/${player.userId}`);
      await statisticsRef.transaction((current) => {
        if (!current) return current;

        const categoryStats = JSON.parse(JSON.stringify(current.categoryStats || {}));
        for (const [category, values] of Object.entries(
          categoryBreakdownByUser[player.userId] || {}
        )) {
          const previous = categoryStats[category] || {
            attempted: 0,
            correct: 0,
            totalTimeMs: 0,
          };
          categoryStats[category] = {
            attempted: previous.attempted + values.attempted,
            correct: previous.correct + values.correct,
            totalTimeMs: previous.totalTimeMs + values.totalTimeMs,
          };
        }

        return {
          ...current,
          matchesPlayed: current.matchesPlayed + 1,
          matchesWon: current.matchesWon + (isWinner ? 1 : 0),
          totalQuestionsAttempted: current.totalQuestionsAttempted + player.questionsSolved,
          correctAnswers: current.correctAnswers + player.correctAnswers,
          incorrectAnswers: current.incorrectAnswers + player.incorrectAnswers,
          totalSolveTimeMs: current.totalSolveTimeMs + player.totalSolveTimeMs,
          bestScore: Math.max(current.bestScore, player.score),
          totalScore: current.totalScore + player.score,
          categoryStats,
          updatedAt: endedAt,
        };
      }, undefined, false);

      const leaderboardRef = this.database.ref(`leaderboard/${player.userId}`);
      await leaderboardRef.transaction((current) => {
        if (!current) return current;
        const matchesPlayed = current.matchesPlayed + 1;
        const matchesWon = current.matchesWon + (isWinner ? 1 : 0);
        const bestScore = Math.max(current.bestScore, player.score);
        const ratingDelta = isWinner
          ? 25 + Math.min(15, Math.floor(player.score / 50))
          : player.rank === 2
            ? 5
            : -8;
        return {
          ...current,
          rating: Math.max(100, current.rating + ratingDelta),
          matchesWon,
          matchesPlayed,
          bestScore,
          winRate: Number(((matchesWon / matchesPlayed) * 100).toFixed(2)),
          updatedAt: endedAt,
        };
      }, undefined, false);
    }

    await this.database.ref('leaderboard').transaction((current) => {
      if (!current) return current;
      const ordered = Object.values(current).sort(
        (a, b) =>
          b.rating - a.rating ||
          b.bestScore - a.bestScore ||
          b.matchesWon - a.matchesWon
      );
      const ranked = { ...current };
      ordered.forEach((entry, index) => {
        ranked[entry.userId] = { ...entry, rankPosition: index + 1 };
      });
      return ranked;
    }, undefined, false);
  }

  async getPlayerStats(userId) {
    await this.ready;
    const [user, statisticsSnapshot, leaderboardSnapshot] = await Promise.all([
      this.getUserWithProfileById(userId),
      this.database.ref(`statistics/${userId}`).get(),
      this.database.ref(`leaderboard/${userId}`).get(),
    ]);
    const stats = statisticsSnapshot.val();
    const leaderboard = leaderboardSnapshot.val();
    if (!user || !stats) return null;

    const averageAnsweringTimeMs = stats.totalQuestionsAttempted > 0
      ? Math.round(stats.totalSolveTimeMs / stats.totalQuestionsAttempted)
      : 0;
    const winPercentage = stats.matchesPlayed > 0
      ? Number(((stats.matchesWon / stats.matchesPlayed) * 100).toFixed(1))
      : 0;
    const recentMatches = await this.getMatchHistory(userId, 20);

    return {
      user: {
        id: user.id,
        username: user.username,
        avatarId: user.avatarId,
        isGuest: user.isGuest,
      },
      matchesPlayed: stats.matchesPlayed,
      matchesWon: stats.matchesWon,
      winPercentage,
      totalQuestionsAttempted: stats.totalQuestionsAttempted,
      correctAnswers: stats.correctAnswers,
      incorrectAnswers: stats.incorrectAnswers,
      averageAnsweringTimeMs,
      bestScore: stats.bestScore,
      totalScore: stats.totalScore,
      rating: leaderboard?.rating ?? 1000,
      currentRanking: leaderboard?.rankPosition ?? null,
      categoryStats: stats.categoryStats || {},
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

  async getMatchHistory(userId, limit = 30) {
    await this.ready;
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const snapshot = await this.database
      .ref(`history/${userId}`)
      .orderByChild('endedAt')
      .limitToLast(safeLimit)
      .get();
    return Object.values(asObject(snapshot.val())).sort(
      (a, b) => new Date(b.endedAt) - new Date(a.endedAt)
    );
  }

  async getGlobalLeaderboard(limit = 50) {
    await this.ready;
    const [leaderboardSnapshot, statisticsSnapshot] = await Promise.all([
      this.database.ref('leaderboard').get(),
      this.database.ref('statistics').get(),
    ]);
    const statistics = asObject(statisticsSnapshot.val());
    const ordered = Object.values(asObject(leaderboardSnapshot.val()))
      .sort(
        (a, b) =>
          b.rating - a.rating ||
          b.bestScore - a.bestScore ||
          b.matchesWon - a.matchesWon
      )
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 50)));

    return ordered.map((entry, index) => {
      const stats = statistics[entry.userId] || {};
      return {
        rank: entry.rankPosition || index + 1,
        userId: entry.userId,
        username: entry.username,
        avatarId: entry.avatarId,
        rating: entry.rating,
        matchesWon: entry.matchesWon,
        matchesPlayed: entry.matchesPlayed,
        winRate: Number(entry.winRate || 0),
        bestScore: entry.bestScore || 0,
        accuracy: stats.totalQuestionsAttempted > 0
          ? Number(((stats.correctAnswers / stats.totalQuestionsAttempted) * 100).toFixed(1))
          : 0,
      };
    });
  }
}
