/**
 * Song Controller
 * Handles REST endpoints for song upload, analysis, and management.
 * Songs are uploaded to a room, analyzed by the Python backend for chord
 * extraction, and the results are stored in-memory for practice mode.
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || 'http://localhost:8002';

// In-memory store: roomId → { filename, chords, key, bpm, duration, ... }
const roomSongData = {};

/**
 * Get the song data for a room.
 */
const getSongData = (roomId) => roomSongData[roomId] || null;

/**
 * Set the song data for a room.
 */
const setSongData = (roomId, data) => {
  roomSongData[roomId] = data;
};

/**
 * Clear song data for a room.
 */
const clearSongData = (roomId) => {
  delete roomSongData[roomId];
};

const registerSongRoutes = (app, io, upload) => {

  // Upload and analyze a song for a room
  app.post('/api/rooms/:roomId/song', upload.single('audioFile'), async (req, res) => {
    const { roomId } = req.params;

    if (!req.file) {
      return res.status(400).json({ status: 'error', message: 'No audio file uploaded' });
    }

    console.log(`[SONG] Upload received for room ${roomId}: ${req.file.originalname} (${req.file.size} bytes)`);

    try {
      // Forward the file to Python for chord extraction
      const formData = new FormData();
      formData.append('audioData', fs.createReadStream(req.file.path), {
        filename: req.file.originalname,
        contentType: req.file.mimetype
      });

      const response = await axios.post(
        `${PYTHON_BACKEND_URL}/api/v1/analyze-song`,
        formData,
        {
          headers: formData.getHeaders(),
          timeout: 120000, // 2 minute timeout — full song analysis can take a while
          maxContentLength: 50 * 1024 * 1024
        }
      );

      if (response.data && response.data.status === 'success') {
        const songData = {
          filename: req.file.originalname,
          uploadedAt: new Date().toISOString(),
          ...response.data.data
        };

        // Store in memory
        setSongData(roomId, songData);

        console.log(`[SONG] Analysis complete for room ${roomId}: ${songData.chord_count} chords, key=${songData.key}, bpm=${songData.bpm}`);

        // Broadcast to all room members via socket
        if (io) {
          io.to(roomId).emit('song-loaded', songData);
        }

        // Clean up the uploaded temp file
        fs.unlink(req.file.path, () => {});

        res.json({ status: 'success', data: songData });
      } else {
        fs.unlink(req.file.path, () => {});
        const errMsg = response.data?.message || 'Python analysis failed';
        console.error(`[SONG ERROR] ${errMsg}`);
        res.status(500).json({ status: 'error', message: errMsg });
      }
    } catch (err) {
      // Clean up temp file on error
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      console.error(`[SONG ERROR] ${err.message}`);
      res.status(500).json({ status: 'error', message: err.message });
    }
  });

  // Get the analyzed song for a room
  app.get('/api/rooms/:roomId/song', (req, res) => {
    const { roomId } = req.params;
    const data = getSongData(roomId);

    if (data) {
      res.json({ status: 'success', data });
    } else {
      res.status(404).json({ status: 'error', message: 'No song loaded for this room' });
    }
  });

  // Remove the song from a room
  app.delete('/api/rooms/:roomId/song', (req, res) => {
    const { roomId } = req.params;
    clearSongData(roomId);

    // Broadcast removal to room
    if (io) {
      io.to(roomId).emit('song-removed');
    }

    console.log(`[SONG] Song removed from room ${roomId}`);
    res.json({ status: 'success', message: 'Song removed' });
  });
};

module.exports = { registerSongRoutes, getSongData, clearSongData };
