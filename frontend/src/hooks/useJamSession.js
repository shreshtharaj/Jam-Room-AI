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

    socket.on('connect', () => {
      setIsConnected(true);
      socket.emit('join-room', { roomId, userId: socket.id, username, instrument });
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('room-joined', (data) => {
      setParticipants(prev => {
        if (!prev.find(p => p.id === data.userId)) {
          return [...prev, { id: data.userId, name: data.username || `User ${data.userId.substring(0, 4)}`, instrument: data.instrument || 'Vocals' }];
        }
        return prev;
      });
    });

    socket.on('room-state', (users) => {
      const mappedUsers = users.map(u => ({
        id: u.userId,
        name: u.userId === socket.id ? `${username} (You)` : (u.username || `User ${u.userId.substring(0, 4)}`),
        instrument: u.instrument
      }));
      setParticipants(mappedUsers);
    });

    socket.on('user-left', (data) => {
      setParticipants(prev => prev.filter(p => p.id !== data.userId));
      setFeedback(prev => {
        const newFb = {...prev};
        delete newFb[data.userId];
        return newFb;
      });
    });

    socket.on('jam-feedback', (data) => {
      console.log('[FEEDBACK] Received jam-feedback:', data);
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
    });

    socket.on('song-loaded', (data) => {
      console.log('[SONG] Song loaded:', data.filename);
      setSongData(data);
    });

    socket.on('song-removed', () => {
      console.log('[SONG] Song removed');
      setSongData(null);
      setPracticeStartTime(null);
      setChordMatchHistory([]);
      setLatestChordMatch(null);
      setUserAccuracies({});
    });

    socket.on('practice-start', ({ startTime }) => {
      setPracticeStartTime(startTime);
    });

    socket.on('practice-stop', () => {
      setPracticeStartTime(null);
    });

    socket.on('practice-summary', (summary) => {
      console.log('[PRACTICE] Received practice summary:', summary);
      setPracticeSummary(summary);
    });

    socket.on('synergy-update', (data) => {
      setLiveSynergy(data);
    });

    fetchSongData(roomId).then(data => {
      if (data) setSongData(data);
    }).catch(() => {});

    return () => {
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
