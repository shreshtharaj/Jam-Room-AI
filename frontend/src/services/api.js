// Auto-detect backend API base URL.
//
// Strategy:
//   - localhost:5173  (Vite dev) → http://localhost:3001/api
//   - <ip>:3444       (Node HTTPS proxy, mobile) → /api  (same-origin, avoids cert re-validation)
//   - <ip>:5173       (Vite exposed on network) → https://<ip>:3444/api

const BACKEND_HOST = window.location.hostname || 'localhost';
const BACKEND_PORT = window.location.port;
const isLocalhost = BACKEND_HOST === 'localhost' || BACKEND_HOST === '127.0.0.1';
// When the page is served directly by the Node HTTPS proxy on 3444,
// use a same-origin relative URL so the browser doesn't need to re-validate
// the self-signed cert for fetch() calls.
const isServedFromNode = BACKEND_PORT === '3444';

let API_BASE_URL;
if (isLocalhost) {
  API_BASE_URL = 'http://localhost:3001/api';
} else if (isServedFromNode) {
  // Same server — use relative URL (no cert hassle)
  API_BASE_URL = '/api';
} else {
  // Vite exposed on network (port 5173) — point at Node HTTPS
  API_BASE_URL = `https://${BACKEND_HOST}:3444/api`;
}

console.log('[API] Base URL:', API_BASE_URL);

/**
 * Check if a room exists (used by Landing page join flow)
 */
export const checkRoom = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Room not found');
  }
  return data.data;
};

export const createRoom = async () => {
  const response = await fetch(`${API_BASE_URL}/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to create room');
  }
  
  return data.data;
};

export const getRoomDetails = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}`);
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Room not found');
  }
  
  return data.data;
};

export const joinRoom = async (roomId, userId, username, instrument) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, username, instrument })
  });
  
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to join room');
  }
  
  return data.data;
};

export const getActiveRooms = async () => {
  const response = await fetch(`${API_BASE_URL}/rooms`);
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch rooms');
  }
  
  return data.data;
};

/**
 * Upload a song for a room to analyze chords
 * @param {string} roomId 
 * @param {File} file — audio file (MP3, WAV, etc.)
 * @returns {Promise<object>} Analyzed song data with chord timeline
 */
export const uploadSong = async (roomId, file) => {
  const formData = new FormData();
  formData.append('audioFile', file);

  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}/song`, {
    method: 'POST',
    body: formData,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to analyze song');
  }

  return data.data;
};

/**
 * Get the analyzed song data for a room
 * @param {string} roomId 
 * @returns {Promise<object|null>} Song data or null
 */
export const getSongData = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}/song`);
  if (response.status === 404) return null;
  
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch song');
  }

  return data.data;
};

/**
 * Remove the song from a room
 * @param {string} roomId 
 */
export const removeSong = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}/song`, {
    method: 'DELETE',
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to remove song');
  }

  return data;
};
