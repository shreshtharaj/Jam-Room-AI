import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createRoom, checkRoom, getActiveRooms } from '../services/api';
import './Landing.css';

/**
 * Generates a random 6-character alphanumeric room code.
 */
const generateRoomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous chars (0/O, 1/I)
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

const Landing = () => {
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [activeRooms, setActiveRooms] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    // Fetch active rooms on mount
    getActiveRooms()
      .then(rooms => setActiveRooms(rooms))
      .catch(err => console.error('Failed to fetch active rooms:', err));
  }, []);

  const handleCreate = async () => {
    setIsLoading(true);
    const roomId = generateRoomCode();
    try {
      await createRoom(roomId);
      navigate(`/room/${roomId}`);
    } catch (err) {
      setError(err.message || 'Failed to create room');
    } finally {
      setIsLoading(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setError('Please enter a room code.');
      return;
    }
    if (code.length < 4) {
      setError('Room code must be at least 4 characters.');
      return;
    }
    
    setIsLoading(true);
    setError('');
    
    try {
      await checkRoom(code);
      navigate(`/room/${code}`);
    } catch (err) {
      // TypeError = network failure (cert not trusted, server down, etc.)
      if (err instanceof TypeError) {
        setError('Cannot reach server. Make sure you accepted the certificate warning and are on the same Wi-Fi.');
      } else {
        setError(err.message || 'Room not found');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="landing-container">
      {/* Hero Section */}
      <div className="hero">
        <h1 className="hero-title">
          <img className="hero-logo" src="/jam-room-ai-logo.png" alt="AI Jam Room" />
        </h1>
        <p className="tagline">
          Collaborate with musicians in real-time. Get instant AI-powered
          feedback on pitch, rhythm, and harmony.
        </p>
      </div>

      {/* Action Cards */}
      <div className="action-cards">
        {/* Create Room Card */}
        <div className="action-card glass-panel">
          <div className="card-icon create">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </div>
          <h2>Create Room</h2>
          <p>Start a new jam session and invite your bandmates with a unique room code.</p>
          <button
            className="landing-btn primary"
            onClick={handleCreate}
            id="create-room-btn"
            disabled={isLoading}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {isLoading ? 'Creating...' : 'Create New Room'}
          </button>
        </div>

        {/* Join Room Card */}
        <div className="action-card glass-panel">
          <div className="card-icon join">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
          </div>
          <h2>Join Room</h2>
          <p>Enter a room code shared by a friend to jump into an existing session.</p>
          <form onSubmit={handleJoin} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            <input
              type="text"
              className="landing-input"
              placeholder="Enter room code"
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase());
                setError('');
              }}
              maxLength={8}
              id="join-code-input"
              disabled={isLoading}
            />
            <p className="error-text">{error || '\u00A0'}</p>
            <button
              type="submit"
              className="landing-btn secondary"
              disabled={!joinCode.trim() || isLoading}
              id="join-room-btn"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              {isLoading ? 'Joining...' : 'Join Session'}
            </button>
          </form>
        </div>
      </div>

      {/* Features Strip */}
      <div className="features-strip">
        <div className="feature-item">
          <div className="feature-dot"></div>
          Real-time Audio
        </div>
        <div className="feature-item">
          <div className="feature-dot"></div>
          AI Pitch Analysis
        </div>
        <div className="feature-item">
          <div className="feature-dot"></div>
          Multi-instrument
        </div>
      </div>
    </div>
  );
};

export default Landing;
