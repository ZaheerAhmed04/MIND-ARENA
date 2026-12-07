import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { emitWithAck, getSocket } from '../services/socket';
import { soundFX } from '../utils/sound';

const ArenaContext = createContext(null);

export function ArenaProvider({ children }) {
  const { user, token } = useAuth();
  const navigate = useNavigate();

  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState(null);
  const [match, setMatch] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionNumber, setQuestionNumber] = useState(1);
  const [questionStartedAtMs, setQuestionStartedAtMs] = useState(null);
  const [myStats, setMyStats] = useState({
    energy: 100,
    score: 0,
    questionsSolved: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    status: 'active',
  });
  const [lastAnswerFeedback, setLastAnswerFeedback] = useState(null);
  const [energyPulse, setEnergyPulse] = useState(null);
  const [matchResults, setMatchResults] = useState(null);
  const [arenaNotice, setArenaNotice] = useState(null);

  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    if (!token || !user) {
      setConnected(false);
      return;
    }

    const socket = getSocket(token);
    if (!socket) return;

    const onConnect = () => {
      setConnected(true);
      socket.emit('sync_state', {}, (res) => {
        if (res?.room) setRoom(res.room);
        if (res?.match) {
          setMatch(res.match);
          setLeaderboard(res.match.leaderboard || []);
        }
        if (res?.myState) {
          setMyStats({
            energy: res.myState.energy,
            score: res.myState.score,
            questionsSolved: res.myState.questionsSolved,
            correctAnswers: res.myState.correctAnswers,
            incorrectAnswers: res.myState.incorrectAnswers,
            status: res.myState.status,
          });
          setQuestionNumber(res.myState.questionNumber);
          setCurrentQuestion(res.myState.question);
          setQuestionStartedAtMs(res.myState.questionStartedAtMs);
        }
      });
    };

    const onDisconnect = () => setConnected(false);

    const onRoomCreated = ({ room: createdRoom }) => {
      setRoom(createdRoom);
    };

    const onRoomUpdated = ({ room: updatedRoom, resetToLobby }) => {
      setRoom(updatedRoom);
      if (resetToLobby) {
        setMatch(null);
        setMatchResults(null);
        setCurrentQuestion(null);
        setLastAnswerFeedback(null);
        navigate(`/lobby/${updatedRoom.roomCode}`);
      }
    };

    const onPlayerJoined = ({ player, room: updatedRoom }) => {
      setRoom(updatedRoom);
      if (player && player.userId !== userRef.current?.id) {
        soundFX.join(userRef.current?.soundEnabled);
      }
    };

    const onPlayerLeft = ({ displayName, kicked }) => {
      if (displayName) {
        setArenaNotice(kicked ? `${displayName} was removed by the Host.` : `${displayName} left the room.`);
      }
    };

    const onKicked = ({ reason }) => {
      setRoom(null);
      setMatch(null);
      setArenaNotice(reason || 'You were removed from the room by the Host.');
      navigate('/dashboard');
    };

    const onGameStarted = (payload) => {
      setMatchResults(null);
      setLastAnswerFeedback(null);
      setMatch(payload);
      setLeaderboard(payload.leaderboard || []);
      setMyStats({
        energy: 100,
        score: 0,
        questionsSolved: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        status: 'active',
      });
      navigate(`/arena/${payload.roomCode}`);
    };

    const onQuestionStarted = (payload) => {
      setQuestionNumber(payload.questionNumber);
      setCurrentQuestion(payload.question);
      setQuestionStartedAtMs(payload.startedAtMs);
    };

    const onAnswerResult = (payload) => {
      setLastAnswerFeedback(payload);
      if (payload.isCorrect) {
        soundFX.correct(userRef.current?.soundEnabled);
      } else {
        soundFX.wrong(userRef.current?.soundEnabled);
      }
      setMyStats((prev) => ({
        ...prev,
        energy: payload.energy,
        score: payload.score,
        questionsSolved: prev.questionsSolved + 1,
        correctAnswers: prev.correctAnswers + (payload.isCorrect ? 1 : 0),
        incorrectAnswers: prev.incorrectAnswers + (payload.isCorrect ? 0 : 1),
      }));
    };

    const onEnergyUpdated = (payload) => {
      if (payload.userId === userRef.current?.id) {
        setMyStats((prev) => ({ ...prev, energy: payload.energy }));
        if (payload.delta !== 0) {
          setEnergyPulse({ delta: payload.delta, key: Date.now() });
        }
      }
      setLeaderboard((prev) =>
        prev.map((p) => (p.userId === payload.userId ? { ...p, energy: payload.energy } : p))
      );
    };

    const onLeaderboardUpdated = (payload) => {
      setLeaderboard(payload.leaderboard || []);
      const me = (payload.leaderboard || []).find((p) => p.userId === userRef.current?.id);
      if (me) {
        setMyStats({
          energy: me.energy,
          score: me.score,
          questionsSolved: me.questionsSolved,
          correctAnswers: me.correctAnswers,
          incorrectAnswers: me.incorrectAnswers,
          status: me.status,
        });
      }
    };

    const onPlayerEliminated = (payload) => {
      if (payload.userId === userRef.current?.id) {
        soundFX.eliminated(userRef.current?.soundEnabled);
        setMyStats((prev) => ({ ...prev, energy: 0, status: 'eliminated' }));
      }
      setArenaNotice(`${payload.displayName} has been eliminated!`);
    };

    const onPlayerDisconnected = (payload) => {
      setArenaNotice(`${payload.displayName} disconnected.`);
    };

    const onPlayerReconnected = (payload) => {
      setArenaNotice(`${payload.displayName} reconnected.`);
    };

    const onGameFinished = (payload) => {
      setMatchResults(payload);
      setMatch((prev) => (prev ? { ...prev, status: 'completed' } : prev));
      setLeaderboard(payload.rankings || []);
      if (payload.winner?.userId === userRef.current?.id) {
        soundFX.victory(userRef.current?.soundEnabled);
      }
      navigate(`/results/${payload.matchId}`);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room_created', onRoomCreated);
    socket.on('room_updated', onRoomUpdated);
    socket.on('player_joined', onPlayerJoined);
    socket.on('player_left', onPlayerLeft);
    socket.on('kicked_from_room', onKicked);
    socket.on('game_started', onGameStarted);
    socket.on('question_started', onQuestionStarted);
    socket.on('answer_result', onAnswerResult);
    socket.on('energy_updated', onEnergyUpdated);
    socket.on('leaderboard_updated', onLeaderboardUpdated);
    socket.on('player_eliminated', onPlayerEliminated);
    socket.on('player_disconnected', onPlayerDisconnected);
    socket.on('player_reconnected', onPlayerReconnected);
    socket.on('game_finished', onGameFinished);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room_created', onRoomCreated);
      socket.off('room_updated', onRoomUpdated);
      socket.off('player_joined', onPlayerJoined);
      socket.off('player_left', onPlayerLeft);
      socket.off('kicked_from_room', onKicked);
      socket.off('game_started', onGameStarted);
      socket.off('question_started', onQuestionStarted);
      socket.off('answer_result', onAnswerResult);
      socket.off('energy_updated', onEnergyUpdated);
      socket.off('leaderboard_updated', onLeaderboardUpdated);
      socket.off('player_eliminated', onPlayerEliminated);
      socket.off('player_disconnected', onPlayerDisconnected);
      socket.off('player_reconnected', onPlayerReconnected);
      socket.off('game_finished', onGameFinished);
    };
  }, [token, user?.id]);

  // Actions
  const createRoom = async (payload) => {
    const res = await emitWithAck(getSocket(token), 'create_room', payload);
    setRoom(res.room);
    return res.room;
  };

  const joinRoom = async (roomCode, playerName) => {
    const res = await emitWithAck(getSocket(token), 'join_room', { roomCode, playerName });
    setRoom(res.room);
    if (res.synced?.match) {
      setMatch(res.synced.match);
      setLeaderboard(res.synced.match.leaderboard || []);
    }
    if (res.synced?.myState) {
      setMyStats(res.synced.myState);
      setQuestionNumber(res.synced.myState.questionNumber);
      setCurrentQuestion(res.synced.myState.question);
      setQuestionStartedAtMs(res.synced.myState.questionStartedAtMs);
    }
    return res.room;
  };

  const setReady = async (isReady) => {
    const res = await emitWithAck(getSocket(token), 'player_ready', {
      roomCode: room?.roomCode,
      isReady,
    });
    setRoom(res.room);
  };

  const updateRoomSettings = async (settings) => {
    const res = await emitWithAck(getSocket(token), 'update_room_settings', {
      roomCode: room?.roomCode,
      settings,
    });
    setRoom(res.room);
  };

  const kickPlayer = async (targetUserId) => {
    const res = await emitWithAck(getSocket(token), 'kick_player', {
      roomCode: room?.roomCode,
      targetUserId,
    });
    setRoom(res.room);
  };

  const leaveRoom = async () => {
    if (room?.roomCode) {
      await emitWithAck(getSocket(token), 'player_left', { roomCode: room.roomCode }).catch(() => {});
    }
    setRoom(null);
    setMatch(null);
    setMatchResults(null);
    setCurrentQuestion(null);
    navigate('/dashboard');
  };

  const startGame = async () => {
    await emitWithAck(getSocket(token), 'start_game', { roomCode: room?.roomCode });
  };

  const submitAnswer = async (selectedIndex) => {
    return emitWithAck(getSocket(token), 'submit_answer', {
      roomCode: match?.roomCode || room?.roomCode,
      questionNumber,
      selectedIndex,
    });
  };

  const playAgain = async () => {
    await emitWithAck(getSocket(token), 'play_again', {
      roomCode: matchResults?.roomCode || room?.roomCode,
    });
  };

  const syncRoomState = async (roomCode) => {
    const res = await emitWithAck(getSocket(token), 'sync_state', { roomCode });
    if (res?.room) setRoom(res.room);
    if (res?.match) {
      setMatch(res.match);
      setLeaderboard(res.match.leaderboard || []);
    }
    if (res?.myState) {
      setMyStats(res.myState);
      setQuestionNumber(res.myState.questionNumber);
      setCurrentQuestion(res.myState.question);
      setQuestionStartedAtMs(res.myState.questionStartedAtMs);
    }
    return res;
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
      }}
    >
      {children}
    </ArenaContext.Provider>
  );
}

export function useArena() {
  return useContext(ArenaContext);
}
