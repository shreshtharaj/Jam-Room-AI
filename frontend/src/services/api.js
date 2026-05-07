// Auto-detect backend host and protocol.
// On localhost: use http://localhost:3001 (secure context already)
// On network: the HTTPS proxy at port 3444 serves both the app AND the API,
//             so use the same origin (same host + port as the page).
const BACKEND_HOST = window.location.hostname || 'localhost';
const isLocalhost = BACKEND_HOST === 'localhost' || BACKEND_HOST === '127.0.0.1';

let API_BASE_URL;
if (isLocalhost) {
  API_BASE_URL = 'http://localhost:3001/api';
} else {
  // On network, the page is served from the HTTPS proxy — API is on the same origin
  API_BASE_URL = `${window.location.protocol}//${window.location.host}/api`;
}

/**
 * Creates a new room
 * @param {string} roomId 
 * @returns {Promise<object>} The created room data
 */
export const createRoom = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ roomId }),
  });
  
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Failed to create room');
  }
  
  return data.data;
};

/**
 * Checks if a room exists
 * @param {string} roomId 
 * @returns {Promise<object>} The room data if it exists
 */
export const checkRoom = async (roomId) => {
  const response = await fetch(`${API_BASE_URL}/rooms/${roomId}`);
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Room not found');
  }
  
  return data.data;
};

/**
 * Gets a list of active rooms
 * @returns {Promise<Array>} List of rooms
 */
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
