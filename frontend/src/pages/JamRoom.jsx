import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { socket } from '../services/socket';
import { useAudioCapture } from '../hooks/useAudioCapture';
import RemoteUserAudio from '../components/RemoteUserAudio';
import AudioVisualizer from '../components/AudioVisualizer';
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

  // Handle incoming audio data from the mic
  const handleAudioData = useCallback((audioBlob) => {
    if (isConnected) {
      socket.emit('audio-stream', {
        roomId,
        userId: socket.id,
        audioData: audioBlob
      });
    }
  }, [isConnected, roomId]);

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
      // Audio stream is now handled by the RemoteUserAudio component!
    });

    socket.on('jam-feedback', (data) => {
      setFeedback(prev => ({
        ...prev,
        [data.userId]: data
      }));
    });

    return () => {
      socket.disconnect();
    };
  }, [hasJoined, roomId]);

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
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
          <div className="controls-panel glass-panel">
            <h2>Your Stage</h2>
            <p style={{ color: 'var(--text-muted)' }}>
              {isRecording ? 'Broadcasting live to the room...' : 'Ready to jam? Start capturing audio.'}
            </p>
            
            {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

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

            <div className="visualizer-wrapper">
              <AudioVisualizer stream={stream} isActive={isRecording} />
              {!isRecording && (
                <div className="visualizer-label">WAITING FOR AUDIO</div>
              )}
            </div>
          </div>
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
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{marginRight: '8px'}}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
              AI Feedback
            </h3>
            {Object.keys(feedback).length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                Waiting for enough audio data to analyze pitch and rhythm synergy...
              </p>
            ) : (
              <div className="feedback-list" style={{display: 'flex', flexDirection: 'column', gap: '1rem'}}>
                {Object.values(feedback).map(f => (
                  <div key={f.userId} style={{padding: '1rem', background: 'rgba(255,255,255,0.05)', borderRadius: '12px'}}>
                    <h4 style={{marginBottom: '0.5rem', color: 'var(--primary)'}}>
                      {f.userId === socket.id ? 'You' : `User ${f.userId.substring(0,4)}`}
                    </h4>
                    <div style={{display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem'}}>
                      <span>Pitch: <strong style={{color: 'white'}}>{f.dominant_pitch}</strong></span>
                      <span>BPM: <strong style={{color: 'white'}}>{f.bpm}</strong></span>
                    </div>
                    <div style={{marginTop: '0.8rem', fontSize: '0.75rem', color: 'var(--text-muted)'}}>
                      Onset Energy
                      <div style={{marginTop: '0.3rem', height: '4px', background: 'rgba(0,0,0,0.3)', borderRadius: '2px'}}>
                        <div style={{height: '100%', width: `${Math.min(f.onset_strength[1] * 100, 100)}%`, background: 'linear-gradient(90deg, var(--primary), var(--secondary))', borderRadius: '2px'}}></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default JamRoom;
