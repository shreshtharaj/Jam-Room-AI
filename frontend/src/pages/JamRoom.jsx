import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { socket } from '../services/socket';
import { removeSong } from '../services/api';
import { useAudioCapture } from '../hooks/useAudioCapture';
import { useJamSession } from '../hooks/useJamSession';
import RemoteUserAudio from '../components/RemoteUserAudio';
import AudioVisualizer from '../components/AudioVisualizer';
import LiveFeedbackPanel from '../components/LiveFeedbackPanel';
import PersonalFeedbackPanel from '../components/PersonalFeedbackPanel';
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

  const {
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
    practiceSummary,
    setPracticeSummary,
    liveSynergy,
    resetSession,
  } = useJamSession(roomId, hasJoined, username, instrument);

  // Session timer tracking
  const [sessionStartTime, setSessionStartTime] = useState(null);
  const [showSummary, setShowSummary] = useState(false);
  const [sessionDuration, setSessionDuration] = useState(0);
  const [practiceElapsed, setPracticeElapsed] = useState(0);
  const sessionTimerRef = useRef(null);
  const practiceTimerRef = useRef(null);
  // Ref to avoid stale closure over practiceStartTime inside the audio callback
  const practiceStartTimeRef = useRef(null);

  // Keep ref in sync with state
  useEffect(() => {
    practiceStartTimeRef.current = practiceStartTime;
  }, [practiceStartTime]);

  // Handle incoming audio data from the mic
  const handleAudioData = useCallback((audioBlob) => {
    if (isConnected) {
      audioBlob.arrayBuffer().then(buffer => {
        socket.emit('audio-stream', {
          roomId,
          userId: socket.id,
          audioData: buffer,
          // Use ref to get current value — avoids stale closure over practiceStartTime
          practiceStartTime: practiceStartTimeRef.current
        });
      });
    }
  }, [isConnected, roomId]); // practiceStartTime intentionally omitted — read from ref

  const { isRecording, error, stream, startRecording, stopRecording } = useAudioCapture(handleAudioData);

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
      if (sessionTimerRef.current) clearInterval(sessionTimerRef.current);
    };
  }, [isRecording, sessionStartTime]);

  // Practice elapsed timer
  useEffect(() => {
    if (isRecording && practiceStartTime && songData) {
      practiceTimerRef.current = setInterval(() => {
        setPracticeElapsed((Date.now() - practiceStartTime) / 1000);
      }, 200);
    } else {
      if (practiceTimerRef.current) clearInterval(practiceTimerRef.current);
    }

    return () => {
      if (practiceTimerRef.current) clearInterval(practiceTimerRef.current);
    };
  }, [isRecording, practiceStartTime, songData]);

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
      if (sessionStartTime) {
        setSessionDuration(Math.floor((Date.now() - sessionStartTime) / 1000));
      }
      if (songData) {
        socket.emit('practice-stop', { roomId });
        setPracticeStartTime(null);
        setPracticeElapsed(0);
      }
      setShowSummary(true);
    } else {
      resetSession();
      const now = Date.now();
      setSessionStartTime(now);
      setSessionDuration(0);
      
      if (songData) {
        setPracticeStartTime(now);
        setPracticeElapsed(0);
        socket.emit('practice-start', { roomId, startTime: now });
      }
      
      startRecording();
    }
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
    if (username.trim()) setHasJoined(true);
  };

  const copyRoomCode = () => {
    navigator.clipboard.writeText(roomId);
  };

  const handleCloseSummary = () => setShowSummary(false);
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
          <h1>
            <img className="brand-logo" src="/jam-room-ai-logo.png" alt="AI Jam Room" />
          </h1>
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

          <div className="visualizer-panel glass-panel">
            <div className="visualizer-wrapper">
              <AudioVisualizer stream={stream} isActive={isRecording} />
              {!isRecording && (
                <div className="visualizer-label">WAITING FOR AUDIO</div>
              )}
            </div>
          </div>

          {!songData && !isRecording && (
            <SongUploader roomId={roomId} onSongLoaded={setSongData} />
          )}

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

          {/* ── Personal feedback — visible only to the local user ── */}
          <PersonalFeedbackPanel
            instrument={instrument}
            localFeedback={feedback[socket.id]}
            isRecording={isRecording}
            username={username}
          />

          <div className="feedback-panel glass-panel">
            <h3 className="panel-title">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{marginRight: '8px'}}><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>
              Band Feedback
            </h3>
            <LiveFeedbackPanel allFeedback={feedback} participants={participants} isRecording={isRecording} localUserId={socket.id} liveSynergy={liveSynergy} />
          </div>
        </div>
      </div>

      {showSummary && (
        <SessionSummary
          feedbackHistory={feedbackHistory}
          sessionDuration={sessionDuration}
          chordMatchHistory={chordMatchHistory}
          songData={songData}
          practiceSummary={practiceSummary}
          userAccuracies={userAccuracies}
          participants={participants}
          localUserId={socket.id}
          localInstrument={instrument}
          localUsername={username}
          onClose={handleCloseSummary}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  );
};

export default JamRoom;
