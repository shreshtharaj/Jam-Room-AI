/**
 * Room Controller
 * Handles REST endpoints for room management.
 */

const roomStore = require('../services/roomStore');

const registerRoomRoutes = (app) => {

  // Generate a random 6-char room code
  const generateRoomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  };

  // Create a new room
  app.post('/api/rooms', (req, res) => {
    let { roomId } = req.body || {};
    
    // Auto-generate roomId if not provided
    if (!roomId) {
      roomId = generateRoomCode();
    }

    try {
      const room = roomStore.getRoom(roomId);
      if (room) {
         // Return existing room info if client tries to recreate
         return res.status(200).json({ status: 'success', data: room, message: 'Room already exists' });
      }

      const newRoom = roomStore.createRoom(roomId);
      res.status(201).json({ status: 'success', data: newRoom });
    } catch (err) {
      console.error('Error creating room:', err);
      res.status(500).json({ status: 'error', message: 'Internal server error' });
    }
  });

  // List active rooms
  app.get('/api/rooms', (req, res) => {
    try {
      const rooms = roomStore.getActiveRooms();
      res.json({ status: 'success', data: rooms });
    } catch (err) {
      console.error('Error listing rooms:', err);
      res.status(500).json({ status: 'error', message: 'Internal server error' });
    }
  });

  // Check room status
  app.get('/api/rooms/:roomId', (req, res) => {
    const { roomId } = req.params;
    try {
      const room = roomStore.getRoom(roomId);
      if (room) {
        res.json({ status: 'success', data: room });
      } else {
        res.status(404).json({ status: 'error', message: 'Room not found' });
      }
    } catch (err) {
      console.error('Error getting room:', err);
      res.status(500).json({ status: 'error', message: 'Internal server error' });
    }
  });
};

module.exports = { registerRoomRoutes };
