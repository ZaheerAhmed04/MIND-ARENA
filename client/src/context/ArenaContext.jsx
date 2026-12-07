import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onDisconnect, onValue, ref, set } from 'firebase/database';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { apiRequest } from '../services/api';
import { auth, database } from '../services/firebase';
import { soundFX } from '../utils/sound';

const ArenaContext = createContext(null);

function deserializeRoom(value) {
  if (!value) return null;
  const players = Object.values(value.players || {});
  return {
    ...value,
    players,
    readyCount: players.filter((player) => player.isReady).length,
  };
}

function emptyPlayerStats() {
  return {
    energy: 100,
    score: 0,
    questionsSolved: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    status: 'active',
  };
}

export function ArenaProvider({ children }) {
  const { user, token } = useAuth();
  const navigate = useNavigate();

  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState(null);
  const [roomCode, setRoomCode] = useState(null);
  const [match, setMatch] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [questionStartedAtMs, setQuestionStartedAtMs] = useState(null);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0);
  const [myStats, setMyStats] = useState(emptyPlayerStats);
  const [lastAnswerFeedback, setLastAnswerFeedback] = useState(null);
  const [energyPulse, setEnergyPulse] = useState(null);
  const [matchResults, setMatchResults] = useState(null);
  const [arenaNotice, setArenaNotice] = useState(null);
  const previousRoomRef = useRef(null);
  const resultMatchIdRef = useRef(null);
  const heartbeatInFlightRef = useRef(false);

  useEffect(() => {
    if (!database || !user) {
      setConnected(false);
      return undefined;
    }

    const connectedRef = ref(database, '.info/connected');
    let active = true;
    const stop = onValue(connectedRef, async (snapshot) => {
      const online = snapshot.val() === true;
      setConnected(online);
      if (!online || !roomCode || !auth?.currentUser) return;
      try {
        const presenceRef = ref(database, `presence/${roomCode}/${user.id}`);
        await onDisconnect(presenceRef).set(false);
        if (active) await set(presenceRef, true);
      } catch (error) {
        if (active) setArenaNotice(error.message || 'Could not update your online status.');
      }
    }, (error) => {
      if (active) {
        setConnected(false);
        setArenaNotice(error.message || 'Realtime Database connection failed.');
      }
    });

    return () => {
      active = false;
      stop();
    };
  }, [database, roomCode, user?.id]);

  useEffect(() => {
    if (!database || !user || !roomCode) {
      previousRoomRef.current = null;
      return undefined;
    }

    previousRoomRef.current = null;
    const roomRefPath = ref(database, `rooms/${roomCode}`);
    const stopRoom = onValue(roomRefPath, (snapshot) => {
      const nextRoom = deserializeRoom(snapshot.val());
      const previous = previousRoomRef.current;
      if (!nextRoom) {
        setRoom(null);
        setMatch(null);
        setLeaderboard([]);
        setCurrentQuestion(null);
        return;
      }

      if (previous) {
        const oldIds = new Set(previous.players.map((player) => player.userId));
        const newIds = new Set(nextRoom.players.map((player) => player.userId));
        const joined = nextRoom.players.find((player) => !oldIds.has(player.userId));
        const left = previous.players.find((player) => !newIds.has(player.userId));
        if (joined && joined.userId !== user.id) soundFX.join(user.soundEnabled);
        if (left) setArenaNotice(`${left.displayName} left the room.`);
        const oldMine = previous.game?.leaderboard?.find((player) => player.userId === user.id);
        const newMine = nextRoom.game?.leaderboard?.find((player) => player.userId === user.id);
        if (oldMine && newMine && oldMine.energy !== newMine.energy) {
          setEnergyPulse({ delta: newMine.energy - oldMine.energy, key: Date.now() });
        }

        if (previous.status === 'completed' && nextRoom.status === 'waiting') {
          setMatch(null);
          setMatchResults(null);
          setCurrentQuestion(null);
          setLastAnswerFeedback(null);
          resultMatchIdRef.current = null;
          navigate(`/lobby/${nextRoom.roomCode}`);
        } else if (previous.status === 'waiting' && nextRoom.status === 'in_progress') {
          navigate(`/arena/${nextRoom.roomCode}`);
        }
      }

      previousRoomRef.current = nextRoom;
      setRoom(nextRoom);
      const nextMatch = nextRoom.game || null;
      setMatch(nextMatch);
      setLeaderboard(nextMatch?.leaderboard || []);
      const mine = nextMatch?.leaderboard?.find((player) => player.userId === user.id);
      if (mine) {
        setMyStats({
          energy: mine.energy,
          score: mine.score,
          questionsSolved: mine.questionsSolved,
          correctAnswers: mine.correctAnswers,
          incorrectAnswers: mine.incorrectAnswers,
          status: mine.status,
        });
      } else if (!nextMatch) {
        setMyStats(emptyPlayerStats());
      }

      if (nextRoom.status === 'completed' && nextMatch?.matchId &&
          resultMatchIdRef.current !== nextMatch.matchId) {
        resultMatchIdRef.current = nextMatch.matchId;
        const loadResult = async () => {
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              const results = await apiRequest(`/api/matches/${nextMatch.matchId}`);
              setMatchResults(results);
              if (results.winner?.userId === user.id) soundFX.victory(user.soundEnabled);
              navigate(`/results/${nextMatch.matchId}`);
              return;
            } catch (error) {
              if (attempt === 3) {
                setArenaNotice(error.message || 'Match results are not available yet.');
                resultMatchIdRef.current = null;
                return;
              }
              await new Promise((resolve) => setTimeout(resolve, 350));
            }
          }
        };
        loadResult();
      }
    }, (error) => {
      setArenaNotice(error.message || 'You no longer have access to this room.');
      setRoom(null);
      setMatch(null);
      setRoomCode(null);
      navigate('/dashboard');
    });

    const questionRef = ref(database, `playerQuestions/${roomCode}/${user.id}`);
    const stopQuestion = onValue(questionRef, (snapshot) => {
      const playerQuestion = snapshot.val();
      if (!playerQuestion) {
        setCurrentQuestion(null);
        return;
      }
      setCurrentQuestion(playerQuestion.question || null);
      setQuestionNumber(playerQuestion.questionNumber || 1);
      setQuestionStartedAtMs(playerQuestion.startedAtMs || null);
    }, (error) => {
      setArenaNotice(error.message || 'Could not synchronize your question.');
    });

    const serverOffsetRef = ref(database, '.info/serverTimeOffset');
    const stopOffset = onValue(serverOffsetRef, (snapshot) => {
      setServerTimeOffsetMs(Number(snapshot.val()) || 0);
    });

    return () => {
      stopRoom();
      stopQuestion();
      stopOffset();
    };
  }, [database, roomCode, user?.id, user?.soundEnabled]);

  useEffect(() => {
    if (!user || !token) {
      setRoomCode(null);
      return undefined;
    }
    let active = true;
    apiRequest('/api/rooms/me', { token })
      .then((result) => {
        if (!active) return;
        if (result.room) {
          setRoomCode(result.room.roomCode);
          setRoom(result.room);
          setMatch(result.match || null);
          setLeaderboard(result.match?.leaderboard || []);
          if (result.myState) {
            setMyStats(result.myState);
            setQuestionNumber(result.myState.questionNumber);
            setCurrentQuestion(result.myState.question);
            setQuestionStartedAtMs(result.myState.questionStartedAtMs);
          }
        }
      })
      .catch((error) => {
        if (active) setArenaNotice(error.message || 'Could not restore your room session.');
      });
    return () => {
      active = false;
    };
  }, [token, user?.id]);

  useEffect(() => {
    if (!roomCode || !connected || !token || !room ||
        !['waiting', 'in_progress'].includes(room.status)) return undefined;

    let active = true;
    const pulse = async () => {
      if (!active || heartbeatInFlightRef.current) return;
      heartbeatInFlightRef.current = true;
      try {
        await apiRequest(`/api/rooms/${roomCode}/heartbeat`, { method: 'POST', token });
      } catch (error) {
        if (active) setArenaNotice(error.message || 'Room synchronization failed.');
      } finally {
        heartbeatInFlightRef.current = false;
      }
    };
    const intervalId = setInterval(pulse, 5000);
    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [roomCode, connected, token, room?.status]);

  const createRoom = async (payload) => {
    const response = await apiRequest('/api/rooms', { method: 'POST', body: payload, token });
    setRoom(response.room);
    setRoomCode(response.room.roomCode);
    return response.room;
  };

  const joinRoom = async (code, playerName) => {
    const response = await apiRequest(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: { playerName },
      token,
    });
    setRoom(response.room);
    setRoomCode(response.room.roomCode);
    return response.room;
  };

  const setReady = async (isReady) => {
    const response = await apiRequest(`/api/rooms/${room?.roomCode}/ready`, {
      method: 'POST',
      body: { isReady },
      token,
    });
    setRoom(response.room);
  };

  const updateRoomSettings = async (settings) => {
    const response = await apiRequest(`/api/rooms/${room?.roomCode}/settings`, {
      method: 'PATCH',
      body: { settings },
      token,
    });
    setRoom(response.room);
  };

  const kickPlayer = async (targetUserId) => {
    const response = await apiRequest(`/api/rooms/${room?.roomCode}/kick`, {
      method: 'POST',
      body: { targetUserId },
      token,
    });
    setRoom(response.room);
  };

  const leaveRoom = async () => {
    if (roomCode) {
      await apiRequest(`/api/rooms/${roomCode}/leave`, { method: 'POST', token });
    }
    setRoom(null);
    setRoomCode(null);
    setMatch(null);
    setMatchResults(null);
    setCurrentQuestion(null);
    setLeaderboard([]);
    navigate('/dashboard');
  };

  const startGame = async () => {
    const response = await apiRequest(`/api/rooms/${room?.roomCode}/start`, {
      method: 'POST',
      token,
    });
    setMatch(response.match);
    setLeaderboard(response.match?.leaderboard || []);
    navigate(`/arena/${room.roomCode}`);
  };

  const submitAnswer = async (selectedIndex) => {
    const response = await apiRequest(`/api/rooms/${match?.roomCode || room?.roomCode}/answer`, {
      method: 'POST',
      body: { questionNumber, selectedIndex },
      token,
    });
    const feedback = response.result;
    setLastAnswerFeedback(feedback);
    if (feedback?.isCorrect) {
      soundFX.correct(user?.soundEnabled);
    } else if (feedback) {
      soundFX.wrong(user?.soundEnabled);
    }
    return response;
  };

  const playAgain = async () => {
    const code = matchResults?.roomCode || room?.roomCode;
    const response = await apiRequest(`/api/rooms/${code}/play-again`, {
      method: 'POST',
      token,
    });
    setRoom(response.room);
    setRoomCode(response.room.roomCode);
  };

  const syncRoomState = async (code) => {
    const response = await apiRequest(`/api/rooms/${code}`, { token });
    if (response.room) {
      setRoom(response.room);
      setRoomCode(response.room.roomCode);
      setMatch(response.match || null);
      setLeaderboard(response.match?.leaderboard || []);
      if (response.myState) {
        setMyStats(response.myState);
        setQuestionNumber(response.myState.questionNumber);
        setCurrentQuestion(response.myState.question);
        setQuestionStartedAtMs(response.myState.questionStartedAtMs);
      }
    }
    return response;
  };

  const loadMatchResults = async (matchId) => {
    const results = await apiRequest(`/api/matches/${matchId}`, { token });
    setMatchResults(results);
    return results;
  };

  return (
    <ArenaContext.Provider
      value={{
        connected,
        room,
        match,
        leaderboard,
        currentQuestion,
        questionNumber,
        questionStartedAtMs,
        serverTimeOffsetMs,
        myStats,
        lastAnswerFeedback,
        energyPulse,
        matchResults,
        arenaNotice,
        clearNotice: () => setArenaNotice(null),
        createRoom,
        joinRoom,
        setReady,
        updateRoomSettings,
        kickPlayer,
        leaveRoom,
        startGame,
        submitAnswer,
        playAgain,
        syncRoomState,
        loadMatchResults,
      }}
    >
      {children}
    </ArenaContext.Provider>
  );
}

export function useArena() {
  return useContext(ArenaContext);
}
