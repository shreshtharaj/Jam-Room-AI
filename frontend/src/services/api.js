const API_BASE_URL = 'http://localhost:3001/api';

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
