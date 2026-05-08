import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { socket } from '../services/socket';
import { getSongData as fetchSongData, removeSong } from '../services/api';
import { useAudioCapture } from '../hooks/useAudioCapture';
import RemoteUserAudio from '../components/RemoteUserAudio';
import AudioVisualizer from '../components/AudioVisualizer';
import LiveFeedbackPanel from '../components/LiveFeedbackPanel';
import SessionSummary from '../components/SessionSummary';
import SongUploader from '../components/SongUploader';
import SongPracticePanel from '../components/SongPracticePanel';
import './JamRoom.css';

const JamRoom = () => {
  const { roomId } = useParams();
  const navigate = useNavigate();

  const [hasJoined, setHasJoined] = useState(false);
  const [username, setUsername] = useState('');
  const [instrument, setInstrument] = useState('Guitar');
  const [isConnected, setIsConnected] = useState(false);
  const [feedback, setFeedback] = useState({});
  const [participants, setParticipants] = useState([]);
  
  // Session tracking
  const [feedbackHistory, setFeedbackHistory] = useState([]);
  const [sessionStartTime, setSessionStartTime] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const [sessionDuration, setSessionDuration] = useState(0);
  const sessionTimerRef = useRef(null);

  // Song Practice Mode
  const [songData, setSongData] = useState(null);
  const [practiceStartTime, setPracticeStartTime] = useState(null);
  const [practiceElapsed, setPracticeElapsed] = useState(0);
  const [latestChordMatch, setLatestChordMatch] = useState(null);
  const [chordMatchHistory, setChordMatchHistory] = useState([]);
  const [userAccuracies, setUserAccuracies] = useState({});
  const [practiceSummary, setPracticeSummary] = useState(null);
  const practiceTimerRef = useRef(null);

  // Handle incoming audio data from the mic
  const handleAudioData = useCallback((audioBlob) => {
    if (isConnected) {
      // Convert Blob to ArrayBuffer before sending through Socket.io
      audioBlob.arrayBuffer().then(buffer => {
        socket.emit('audio-stream', {
          roomId,
          userId: socket.id,
          audioData: buffer,
          practiceStartTime: practiceStartTime // Include for chord comparison timing
        });
      });
    }
  }, [isConnected, roomId, practiceStartTime]);

  const { isRecording, error, stream, startRecording, stopRecording } = useAudioCapture(handleAudioData);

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

    socket.on('audio-stream', (data) => {
      // Audio stream is handled by the RemoteUserAudio component
    });

    socket.on('jam-feedback', (data) => {
      console.log('[FEEDBACK] Received jam-feedback:', data);
      setFeedback(prev => ({
        ...prev,
        [data.userId]: data
      }));
      // Also track in history for session summary
      setFeedbackHistory(prev => [...prev, { ...data, receivedAt: Date.now() }]);

      // Track chord match results for practice mode
      if (data.chordMatch) {
        setLatestChordMatch(data.chordMatch);
        setChordMatchHistory(prev => [...prev, { ...data.chordMatch, userId: data.userId }]);
      }
      // Track per-user accuracy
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

    // Song practice events
    socket.on('song-loaded', (data) => {
      console.log('[SONG] Song loaded:', data.filename);
      setSongData(data);
    });

    socket.on('song-removed', () => {
      console.log('[SONG] Song removed');
      setSongData(null);
      setPracticeStartTime(null);
      setPracticeElapsed(0);
      setChordMatchHistory([]);
      setLatestChordMatch(null);
      setUserAccuracies({});
    });

    socket.on('practice-start', ({ startTime }) => {
      setPracticeStartTime(startTime);
    });

    socket.on('practice-stop', () => {
      setPracticeStartTime(null);
      setPracticeElapsed(0);
    });

    socket.on('practice-summary', (summary) => {
      console.log('[PRACTICE] Received practice summary:', summary);
      setPracticeSummary(summary);
    });

    // Check if room already has a song loaded
    fetchSongData(roomId).then(data => {
      if (data) setSongData(data);
    }).catch(() => {});

    return () => {
      socket.disconnect();
    };
  }, [hasJoined, roomId]);

  // Session timer — track duration while recording
  useEffect(() => {
    if (isRecording && !sessionStartTime) {
      setSessionStartTime(Date.now());
    }
    
    if (isRecording) {
      sessionTimerRef.current = setInterval(() => {
        if (sessionStartTime) {
          setSessionDuration(Math.floor((Date.now() - sessionStartTime) / 1000));
        }
      }, 1000);
    }

    return () => {
      if (sessionTimerRef.current) {
        clearInterval(sessionTimerRef.current);
      }
    };
  }, [isRecording, sessionStartTime]);

  // Practice elapsed timer — update practice position while recording with a song
  useEffect(() => {
    if (isRecording && practiceStartTime && songData) {
      practiceTimerRef.current = setInterval(() => {
        setPracticeElapsed((Date.now() - practiceStartTime) / 1000);
      }, 200);
    } else {
      if (practiceTimerRef.current) {
        clearInterval(practiceTimerRef.current);
      }
    }

    return () => {
      if (practiceTimerRef.current) {
        clearInterval(practiceTimerRef.current);
      }
    };
  }, [isRecording, practiceStartTime, songData]);

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
      // Calculate final session duration
      if (sessionStartTime) {
        const finalDuration = Math.floor((Date.now() - sessionStartTime) / 1000);
        setSessionDuration(finalDuration);
      }
      // Stop practice timer
      if (songData) {
        socket.emit('practice-stop', { roomId });
        setPracticeStartTime(null);
        setPracticeElapsed(0);
      }
      // Show session summary after stopping
      setShowSummary(true);
    } else {
      // Reset history for new session
      setFeedbackHistory([]);
      setChordMatchHistory([]);
      setLatestChordMatch(null);
      setUserAccuracies({});
      setPracticeSummary(null);
      const now = Date.now();
      setSessionStartTime(now);
      setSessionDuration(0);
      
      // Start practice timer if song is loaded
      if (songData) {
        setPracticeStartTime(now);
        setPracticeElapsed(0);
        socket.emit('practice-start', { roomId, startTime: now });
      }
      
      startRecording();
    }
  };

  const handleSongLoaded = (data) => {
    setSongData(data);
  };

  const handleRemoveSong = async () => {
    try {
      await removeSong(roomId);
      setSongData(null);
      setChordMatchHistory([]);
      setLatestChordMatch(null);
    } catch (err) {
      console.error('Failed to remove song:', err);
    }
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (username.trim()) {
      setHasJoined(true);
    }
  };

  const copyRoomCode = () => {
    navigator.clipboard.writeText(roomId);
  };

  const handleCloseSummary = () => {
    setShowSummary(false);
  };

  const handleBackToLobby = () => {
    setShowSummary(false);
    socket.disconnect();
    navigate('/');
  };



  // Pre-join gate: user must enter name + instrument
  if (!hasJoined) {
    return (
      <div className="jam-room-container" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="join-modal glass-panel">
          <button className="back-btn" onClick={() => navigate('/')} title="Back to lobby">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <h2>Join Session</h2>
          <div className="room-code-display">
            <span className="room-code-label">Room Code</span>
            <span className="room-code-value">{roomId}</span>
          </div>
          <form onSubmit={handleJoin} className="join-form">
            <input
              type="text"
              placeholder="Your Name"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="join-input"
              required
              id="username-input"
              autoFocus
            />
            <select
              value={instrument}
              onChange={e => setInstrument(e.target.value)}
              className="join-select"
              id="instrument-select"
            >
              <option value="Guitar">🎸 Guitar</option>
              <option value="Vocals">🎤 Vocals</option>
              <option value="Bass">🎸 Bass</option>
              <option value="Drums">🥁 Drums</option>
              <option value="Keys">🎹 Keys</option>
            </select>
            <button type="submit" className="join-submit-btn" id="join-session-btn">
              Enter Stage
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="jam-room-container">
      <header className="header">
        <div className="logo-area">
          <h1>AI Jam Room</h1>
          <p>Real-time collaborative music environment</p>
        </div>
        <div className="header-right">
          {isRecording && sessionDuration > 0 && (
            <div className="session-timer glass-panel">
              <div className="timer-dot"></div>
              {Math.floor(sessionDuration / 60)}:{(sessionDuration % 60).toString().padStart(2, '0')}
            </div>
          )}
          <button className="room-code-chip glass-panel" onClick={copyRoomCode} title="Click to copy room code">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            {roomId}
          </button>
          <div className="connection-status glass-panel">
            <div className={`status-dot ${isConnected ? 'connected' : ''}`}></div>
            {isConnected ? 'Live' : 'Connecting...'}
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="stage-area">
          {/* Compact Record Control — always visible */}
          <div className="record-control-bar glass-panel">
            <button 
              className={`record-btn ${isRecording ? 'recording' : ''}`}
              onClick={toggleRecording}
              title={isRecording ? "Stop Recording" : "Start Recording"}
            >
              {isRecording ? (
                <svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>
              ) : (
                <svg viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/><path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/></svg>
              )}
            </button>
            <div className="record-control-info">
              <span className="record-control-title">
                {isRecording ? 'Broadcasting Live...' : 'Ready to Jam'}
              </span>
              <span className="record-control-sub">
                {isRecording ? 'Click to stop' : 'Click to start capturing audio'}
              </span>
            </div>
            {error && <span className="record-error">{error}</span>}
          </div>

          {/* Visualizer */}
          <div className="visualizer-panel glass-panel">
            <div className="visualizer-wrapper">
              <AudioVisualizer stream={stream} isActive={isRecording} />
              {!isRecording && (
                <div className="visualizer-label">WAITING FOR AUDIO</div>
              )}
            </div>
          </div>

          {/* Song Upload — show when no song loaded and not recording */}
          {!songData && !isRecording && (
            <SongUploader roomId={roomId} onSongLoaded={handleSongLoaded} />
          )}

          {/* Song Practice Panel — show when song is loaded */}
          {songData && (
            <SongPracticePanel
              songData={songData}
              practiceElapsed={practiceElapsed}
              latestChordMatch={latestChordMatch}
              chordMatchHistory={chordMatchHistory}
              userAccuracies={userAccuracies}
              participants={participants}
              isRecording={isRecording}
              onRemoveSong={handleRemoveSong}
              localUserId={socket.id}
            />
          )}
        </div>

        <div className="sidebar">
          <div className="participants-panel glass-panel">
            <h3 className="panel-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{marginRight: '8px'}}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
              Band Members
            </h3>
            <ul className="participant-list">
              {participants.map(p => (
                <li key={p.id} className="participant-item">
                  <div className="avatar">{p.name.charAt(0)}</div>
                  <div className="user-info">
                    <div className="name">{p.name}</div>
                    <div className="instrument">{p.instrument}</div>
                  </div>
                  {p.id !== socket.id && <RemoteUserAudio userId={p.id} />}
                </li>
              ))}
            </ul>
          </div>

          <div className="feedback-panel glass-panel">
            <h3 className="panel-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{marginRight: '8px'}}><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>
              Live AI Feedback
            </h3>
            <LiveFeedbackPanel allFeedback={feedback} participants={participants} isRecording={isRecording} localUserId={socket.id} />
          </div>
        </div>
      </div>

      {/* Session Summary Modal */}
      {showSummary && (
        <SessionSummary
          feedbackHistory={feedbackHistory}
          sessionDuration={sessionDuration}
          chordMatchHistory={chordMatchHistory}
          songData={songData}
          practiceSummary={practiceSummary}
          userAccuracies={userAccuracies}
          participants={participants}
          onClose={handleCloseSummary}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  );
};

export default JamRoom;
