import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SEED_QUESTIONS } from '../data/questionBank.js';

export class SupabaseStore {
  constructor(url, serviceRoleKey) {
    this.supabase = createClient(url, serviceRoleKey, {
      auth: { persistSession: false },
    });
    this.seedQuestions().catch((err) => {
      console.error('Supabase question seed warning:', err.message);
    });
  }

  async seedQuestions() {
    const { count, error } = await this.supabase
      .from('questions')
      .select('id', { count: 'exact', head: true });
    if (error || (count && count > 0)) return;

    const payload = SEED_QUESTIONS.map((q) => ({
      id: crypto.randomUUID(),
      category: q.category,
      subcategory: q.subcategory,
      difficulty: q.difficulty,
      question_text: q.questionText,
      options: q.options,
      correct_index: q.correctIndex,
      explanation: q.explanation || '',
    }));
    await this.supabase.from('questions').insert(payload);
  }

  async createUser({ id, email = null, passwordHash = null, authProvider = 'guest', isGuest = true, username, avatarId = 'cyber-fox' }) {
    const userId = id || crypto.randomUUID();
    await this.supabase.from('users').insert({
      id: userId,
      email,
      password_hash: passwordHash,
      auth_provider: authProvider,
      is_guest: isGuest,
    });
    await this.supabase.from('player_profiles').insert({
      user_id: userId,
      username,
      avatar_id: avatarId,
    });
    await this.supabase.from('player_statistics').insert({ user_id: userId });
    await this.supabase.from('leaderboard').insert({
      user_id: userId,
      username,
      avatar_id: avatarId,
    });
    return this.getUserWithProfileById(userId);
  }

  async getUserByEmail(email) {
    const { data: user } = await this.supabase
      .from('users')
      .select('*')
      .ilike('email', email)
      .maybeSingle();
    if (!user) return null;
    return this.getUserWithProfileById(user.id);
  }

  async getUserWithProfileById(userId) {
    const { data: user } = await this.supabase.from('users').select('*').eq('id', userId).maybeSingle();
    if (!user) return null;
    const { data: profile } = await this.supabase.from('player_profiles').select('*').eq('user_id', userId).maybeSingle();
    return {
      id: user.id,
      email: user.email,
      passwordHash: user.password_hash,
      authProvider: user.auth_provider,
      isGuest: user.is_guest,
      username: profile?.username || 'Player',
      avatarId: profile?.avatar_id || 'cyber-fox',
      bio: profile?.bio || '',
      soundEnabled: profile?.sound_enabled ?? true,
      preferredDifficulty: profile?.preferred_difficulty || 'mixed',
      createdAt: user.created_at,
    };
  }

  async updateProfile(userId, { username, avatarId, bio, soundEnabled, preferredDifficulty }) {
    const updates = {};
    if (username !== undefined) updates.username = username;
    if (avatarId !== undefined) updates.avatar_id = avatarId;
    if (bio !== undefined) updates.bio = bio;
    if (soundEnabled !== undefined) updates.sound_enabled = soundEnabled;
    if (preferredDifficulty !== undefined) updates.preferred_difficulty = preferredDifficulty;
    updates.updated_at = new Date().toISOString();

    await this.supabase.from('player_profiles').update(updates).eq('user_id', userId);
    if (username !== undefined || avatarId !== undefined) {
      const lbUpd = { updated_at: updates.updated_at };
      if (username !== undefined) lbUpd.username = username;
      if (avatarId !== undefined) lbUpd.avatar_id = avatarId;
      await this.supabase.from('leaderboard').update(lbUpd).eq('user_id', userId);
    }
    return this.getUserWithProfileById(userId);
  }

  async getQuestionsForMatch(difficulty = 'mixed', limit = 60) {
    let query = this.supabase.from('questions').select('*');
    if (difficulty !== 'mixed') query = query.eq('difficulty', difficulty);
    const { data } = await query;
    const rows = (data || []).sort(() => Math.random() - 0.5).slice(0, limit);
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      subcategory: r.subcategory,
      difficulty: r.difficulty,
      questionText: r.question_text,
      options: r.options,
      correctIndex: r.correct_index,
      explanation: r.explanation,
    }));
  }

  async getQuestionStats() {
    const { data } = await this.supabase.from('questions').select('category, subcategory, difficulty');
    const counts = new Map();
    for (const row of data || []) {
      const key = `${row.category}|${row.subcategory}|${row.difficulty}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([k, count]) => {
      const [category, subcategory, difficulty] = k.split('|');
      return { category, subcategory, difficulty, count };
    });
  }

  async upsertRoom(room) {
    await this.supabase.from('rooms').upsert({
      id: room.id,
      room_code: room.roomCode,
      room_name: room.roomName,
      host_user_id: room.hostUserId,
      max_players: room.maxPlayers,
      visibility: room.visibility,
      difficulty: room.difficulty,
      duration_seconds: room.durationSeconds,
      status: room.status,
      updated_at: new Date().toISOString(),
    });
  }

  async syncRoomPlayers(roomId, players) {
    await this.supabase.from('room_players').delete().eq('room_id', roomId);
    if (players.length > 0) {
      await this.supabase.from('room_players').insert(
        players.map((p) => ({
          room_id: roomId,
          user_id: p.userId,
          display_name: p.displayName,
          avatar_id: p.avatarId,
          is_host: p.isHost,
          is_ready: p.isReady,
          connection_status: p.connectionStatus || 'connected',
        }))
      );
    }
  }

  async createMatch(match) {
    await this.supabase.from('matches').insert({
      id: match.id,
      room_id: match.roomId,
      room_code: match.roomCode,
      room_name: match.roomName,
      difficulty: match.difficulty,
      duration_seconds: match.durationSeconds,
      status: 'in_progress',
      started_at: match.startedAt,
    });
    await this.supabase.from('match_players').insert(
      match.players.map((p) => ({
        match_id: match.id,
        user_id: p.userId,
        display_name: p.displayName,
        avatar_id: p.avatarId,
        energy: 100,
        score: 0,
        status: 'active',
      }))
    );
  }

  async recordAnswer(ans) {
    await this.supabase.from('player_answers').insert({
      match_id: ans.matchId,
      user_id: ans.userId,
      question_id: ans.questionId,
      question_number: ans.questionNumber,
      selected_index: ans.selectedIndex,
      is_correct: ans.isCorrect,
      time_taken_ms: ans.timeTakenMs,
      energy_delta: ans.energyDelta,
      score_delta: ans.scoreDelta,
    });
  }

  async finalizeMatch({ matchId, winnerUserId, endReason, endedAt, rankings, categoryBreakdownByUser }) {
    await this.supabase
      .from('matches')
      .update({ status: 'completed', winner_user_id: winnerUserId, end_reason: endReason, ended_at: endedAt })
      .eq('id', matchId);

    for (const p of rankings) {
      await this.supabase
        .from('match_players')
        .update({
          energy: p.energy,
          score: p.score,
          questions_solved: p.questionsSolved,
          correct_answers: p.correctAnswers,
          incorrect_answers: p.incorrectAnswers,
          total_solve_time_ms: p.totalSolveTimeMs,
          rank_position: p.rank,
          status: p.status,
          eliminated_at: p.eliminatedAt || null,
        })
        .eq('match_id', matchId)
        .eq('user_id', p.userId);

      const { data: statsRow } = await this.supabase.from('player_statistics').select('*').eq('user_id', p.userId).maybeSingle();
      if (statsRow) {
        const existingCat = statsRow.category_stats || {};
        const userCat = categoryBreakdownByUser[p.userId] || {};
        for (const [cat, vals] of Object.entries(userCat)) {
          if (!existingCat[cat]) existingCat[cat] = { attempted: 0, correct: 0, totalTimeMs: 0 };
          existingCat[cat].attempted += vals.attempted;
          existingCat[cat].correct += vals.correct;
          existingCat[cat].totalTimeMs += vals.totalTimeMs;
        }
        const isWinner = p.userId === winnerUserId ? 1 : 0;
        const newPlayed = statsRow.matches_played + 1;
        const newWon = statsRow.matches_won + isWinner;
        const newBest = Math.max(statsRow.best_score, p.score);

        await this.supabase
          .from('player_statistics')
          .update({
            matches_played: newPlayed,
            matches_won: newWon,
            total_questions_attempted: statsRow.total_questions_attempted + p.questionsSolved,
            correct_answers: statsRow.correct_answers + p.correctAnswers,
            incorrect_answers: statsRow.incorrect_answers + p.incorrectAnswers,
            total_solve_time_ms: statsRow.total_solve_time_ms + p.totalSolveTimeMs,
            best_score: newBest,
            total_score: statsRow.total_score + p.score,
            category_stats: existingCat,
            updated_at: endedAt,
          })
          .eq('user_id', p.userId);

        const { data: lbRow } = await this.supabase.from('leaderboard').select('rating').eq('user_id', p.userId).maybeSingle();
        const prevRating = lbRow ? lbRow.rating : 1000;
        const ratingDelta = isWinner ? 25 + Math.min(15, Math.floor(p.score / 50)) : p.rank === 2 ? 5 : -8;
        const nextRating = Math.max(100, prevRating + ratingDelta);
        const winRate = newPlayed > 0 ? Number(((newWon / newPlayed) * 100).toFixed(2)) : 0;

        await this.supabase
          .from('leaderboard')
          .update({
            rating: nextRating,
            matches_won: newWon,
            matches_played: newPlayed,
            best_score: newBest,
            win_rate: winRate,
            updated_at: endedAt,
          })
          .eq('user_id', p.userId);
      }
    }
  }

  async getPlayerStats(userId) {
    const user = await this.getUserWithProfileById(userId);
    const { data: stats } = await this.supabase.from('player_statistics').select('*').eq('user_id', userId).maybeSingle();
    const { data: lb } = await this.supabase.from('leaderboard').select('*').eq('user_id', userId).maybeSingle();
    if (!user || !stats) return null;

    const avgTimeMs = stats.total_questions_attempted > 0 ? Math.round(stats.total_solve_time_ms / stats.total_questions_attempted) : 0;
    const winPercentage = stats.matches_played > 0 ? Number(((stats.matches_won / stats.matches_played) * 100).toFixed(1)) : 0;

    return {
      user: { id: user.id, username: user.username, avatarId: user.avatarId, isGuest: user.isGuest },
      matchesPlayed: stats.matches_played,
      matchesWon: stats.matches_won,
      winPercentage,
      totalQuestionsAttempted: stats.total_questions_attempted,
      correctAnswers: stats.correct_answers,
      incorrectAnswers: stats.incorrect_answers,
      averageAnsweringTimeMs: avgTimeMs,
      bestScore: stats.best_score,
      totalScore: stats.total_score,
      rating: lb?.rating ?? 1000,
      currentRanking: lb?.rank_position ?? null,
      categoryStats: stats.category_stats || {},
      recentMatches: await this.getMatchHistory(userId, 20),
    };
  }

  async getMatchHistory(userId, limit = 30) {
    const { data: rows } = await this.supabase
      .from('match_players')
      .select('*, matches(*)')
      .eq('user_id', userId)
      .order('match_id', { ascending: false })
      .limit(limit);

    const results = [];
    for (const r of rows || []) {
      const m = r.matches;
      if (!m || m.status !== 'completed') continue;
      const { data: parts } = await this.supabase
        .from('match_players')
        .select('*')
        .eq('match_id', m.id)
        .order('rank_position', { ascending: true });

      results.push({
        matchId: m.id,
        roomName: m.room_name,
        roomCode: m.room_code,
        difficulty: m.difficulty,
        durationSeconds: m.duration_seconds,
        endReason: m.end_reason,
        startedAt: m.started_at,
        endedAt: m.ended_at,
        winnerUserId: m.winner_user_id,
        won: m.winner_user_id === userId,
        myResult: {
          rank: r.rank_position,
          score: r.score,
          energy: r.energy,
          questionsSolved: r.questions_solved,
          correctAnswers: r.correct_answers,
          incorrectAnswers: r.incorrect_answers,
          status: r.status,
        },
        participants: (parts || []).map((p) => ({
          userId: p.user_id,
          displayName: p.display_name,
          avatarId: p.avatar_id,
          energy: p.energy,
          score: p.score,
          questionsSolved: p.questions_solved,
          correctAnswers: p.correct_answers,
          incorrectAnswers: p.incorrect_answers,
          rank: p.rank_position,
          status: p.status,
        })),
      });
    }
    return results;
  }

  async getGlobalLeaderboard(limit = 50) {
    const { data } = await this.supabase
      .from('leaderboard')
      .select('*')
      .order('rating', { ascending: false })
      .limit(limit);
    return (data || []).map((r, i) => ({
      rank: r.rank_position || i + 1,
      userId: r.user_id,
      username: r.username,
      avatarId: r.avatar_id,
      rating: r.rating,
      matchesWon: r.matches_won,
      matchesPlayed: r.matches_played,
      winRate: Number(r.win_rate),
      bestScore: r.best_score,
      accuracy: 0,
    }));
  }
}
