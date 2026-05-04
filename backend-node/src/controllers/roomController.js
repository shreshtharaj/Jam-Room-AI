/**
 * Room Controller
 * Handles REST endpoints for room management.
 */

const roomStore = require('../services/roomStore');

const registerRoomRoutes = (app) => {
  // Create a new room
  app.post('/api/rooms', (req, res) => {
    const { roomId } = req.body;
    
    if (!roomId) {
      return res.status(400).json({ status: 'error', message: 'roomId is required' });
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
