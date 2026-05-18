import { useState, useEffect, useRef, useCallback } from 'react';
import { socket } from '../services/socket';
import { getSongData as fetchSongData } from '../services/api';

export const useJamSession = (roomId, hasJoined, username, instrument) => {
  const [isConnected, setIsConnected] = useState(false);
  const [feedback, setFeedback] = useState({});
  const [participants, setParticipants] = useState([]);
  
  // Session tracking
  const [feedbackHistory, setFeedbackHistory] = useState([]);
  
  // Song Practice Mode
  const [songData, setSongData] = useState(null);
  const [practiceStartTime, setPracticeStartTime] = useState(null);
  const [latestChordMatch, setLatestChordMatch] = useState(null);
  const [chordMatchHistory, setChordMatchHistory] = useState([]);
  const [userAccuracies, setUserAccuracies] = useState({});
  const [practiceSummary, setPracticeSummary] = useState(null);
  const [liveSynergy, setLiveSynergy] = useState(null);

  useEffect(() => {
    if (!hasJoined) return;

    // Connect to WebSocket server
    socket.connect();

    // ---- Define named handlers so cleanup can remove only THESE registrations ----
    // Using socket.off(event) without a handler removes ALL listeners globally,
    // which would break any other consumer of the socket singleton.

    const handleConnect = () => {
      setIsConnected(true);
      socket.emit('join-room', { roomId, userId: socket.id, username, instrument });
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleRoomJoined = (data) => {
      setParticipants(prev => {
        if (!prev.find(p => p.id === data.userId)) {
          return [...prev, { id: data.userId, name: data.username || `User ${data.userId.substring(0, 4)}`, instrument: data.instrument || 'Vocals' }];
        }
        return prev;
      });
    };

    const handleRoomState = (users) => {
      const mappedUsers = users.map(u => ({
        id: u.userId,
        name: u.userId === socket.id ? `${username} (You)` : (u.username || `User ${u.userId.substring(0, 4)}`),
        instrument: u.instrument
      }));
      setParticipants(mappedUsers);
    };

    const handleUserLeft = (data) => {
      setParticipants(prev => prev.filter(p => p.id !== data.userId));
      setFeedback(prev => {
        const newFb = {...prev};
        delete newFb[data.userId];
        return newFb;
      });
    };

    const handleJamFeedback = (data) => {
      setFeedback(prev => ({
        ...prev,
        [data.userId]: data
      }));
      setFeedbackHistory(prev => [...prev, { ...data, receivedAt: Date.now() }]);
      if (data.chordMatch) {
        setLatestChordMatch(data.chordMatch);
        setChordMatchHistory(prev => [...prev, { ...data.chordMatch, userId: data.userId }]);
      }
      if (data.userAccuracy) {
        setUserAccuracies(prev => ({
          ...prev,
          [data.userId]: {
            ...data.userAccuracy,
            username: data.username || 'Unknown',
            instrument: data.instrument || 'Unknown'
          }
        }));
      }
    };

    const handleSongLoaded = (data) => {
      setSongData(data);
    };

    const handleSongRemoved = () => {
      setSongData(null);
      setPracticeStartTime(null);
      setChordMatchHistory([]);
      setLatestChordMatch(null);
      setUserAccuracies({});
    };

    const handlePracticeStart = ({ startTime }) => {
      setPracticeStartTime(startTime);
    };

    const handlePracticeStop = () => {
      setPracticeStartTime(null);
    };

    const handlePracticeSummary = (summary) => {
      setPracticeSummary(summary);
    };

    const handleSynergyUpdate = (data) => {
      setLiveSynergy(data);
    };

    // ---- Register handlers ----
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room-joined', handleRoomJoined);
    socket.on('room-state', handleRoomState);
    socket.on('user-left', handleUserLeft);
    socket.on('jam-feedback', handleJamFeedback);
    socket.on('song-loaded', handleSongLoaded);
    socket.on('song-removed', handleSongRemoved);
    socket.on('practice-start', handlePracticeStart);
    socket.on('practice-stop', handlePracticeStop);
    socket.on('practice-summary', handlePracticeSummary);
    socket.on('synergy-update', handleSynergyUpdate);

    fetchSongData(roomId).then(data => {
      if (data) setSongData(data);
    }).catch(() => {});

    return () => {
      // Remove ONLY the handlers registered in this effect instance
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room-joined', handleRoomJoined);
      socket.off('room-state', handleRoomState);
      socket.off('user-left', handleUserLeft);
      socket.off('jam-feedback', handleJamFeedback);
      socket.off('song-loaded', handleSongLoaded);
      socket.off('song-removed', handleSongRemoved);
      socket.off('practice-start', handlePracticeStart);
      socket.off('practice-stop', handlePracticeStop);
      socket.off('practice-summary', handlePracticeSummary);
      socket.off('synergy-update', handleSynergyUpdate);
      socket.disconnect();
    };
  }, [hasJoined, roomId, username, instrument]);

  const resetSession = useCallback(() => {
    setFeedbackHistory([]);
    setChordMatchHistory([]);
    setLatestChordMatch(null);
    setUserAccuracies({});
    setPracticeSummary(null);
    setLiveSynergy(null);
  }, []);

  return {
    isConnected,
    feedback,
    participants,
    feedbackHistory,
    songData,
    setSongData,
    practiceStartTime,
    setPracticeStartTime,
    latestChordMatch,
    setLatestChordMatch,
    chordMatchHistory,
    setChordMatchHistory,
    userAccuracies,
    setUserAccuracies,
    practiceSummary,
    setPracticeSummary,
    liveSynergy,
    resetSession,
  };
};
