/**
 * Room Handler (Socket.io)
 * Manages all real-time WebSocket events:
 *  - join-room: user joins a jam session
 *  - audio-stream: relay audio to peers + forward to Python for analysis
 *  - disconnect: clean up room state
 */

const { bufferAndAnalyze, clearUserBuffer } = require('../services/audioAnalysis');
const roomStore = require('../services/roomStore');
const { getSongData } = require('../controllers/songController');

/**
 * Look up the expected chord at a given timestamp in the song timeline.
 * @param {Array} chords - [{time, duration, chord}, ...]
 * @param {number} elapsed - seconds since practice started
 * @returns {string} The expected chord name
 */
const getExpectedChord = (chords, elapsed) => {
  if (!chords || chords.length === 0) return 'N/C';
  
  // Find the chord whose time window contains the elapsed time
  for (const entry of chords) {
    if (elapsed >= entry.time && elapsed < entry.time + entry.duration) {
      return entry.chord;
    }
  }
  // If past the end of the song, return the last chord
  return chords[chords.length - 1]?.chord || 'N/C';
};

/**
 * Compare a played chord against the expected chord.
 * Returns: "perfect", "good", or "off-key"
 */
const compareChords = (playedChord, expectedChord, songKey) => {
  if (!playedChord || !expectedChord || playedChord === 'N/C' || expectedChord === 'N/C') {
    return 'unknown';
  }
  
  // Normalize chord names (strip trailing numbers, etc.)
  const normalizeChord = (c) => c.replace(/[0-9]/g, '').trim();
  const played = normalizeChord(playedChord);
  const expected = normalizeChord(expectedChord);
  
  // Exact match
  if (played === expected) return 'perfect';
  
  // Root match (e.g., played Am7 vs expected Am)
  const playedRoot = played.replace(/m$|dim$|aug$|7$|m7$/g, '');
  const expectedRoot = played.replace(/m$|dim$|aug$|7$|m7$/g, '');
  if (playedRoot === expectedRoot) return 'good';
  
  // Related chord in key — check if both chords share the same key family
  // This is a simplified check; a more rigorous version would use key signature
  const RELATED_CHORDS = {
    'C Major': ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
    'D Major': ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim'],
    'E Major': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim'],
    'F Major': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim'],
    'G Major': ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'],
    'A Major': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'G#dim'],
    'A Minor': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
    'D Minor': ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb', 'C'],
    'E Minor': ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'],
  };
  
  if (songKey && RELATED_CHORDS[songKey]) {
    const keyChords = RELATED_CHORDS[songKey];
    if (keyChords.includes(played)) return 'good';
  }
  
  return 'off-key';
};

/**
 * Registers all socket event handlers on the given Socket.io server.
 * @param {import('socket.io').Server} io
 */
const registerRoomHandlers = (io) => {
  io.on('connection', (socket) => {
    console.log(`[SOCKET] User connected: ${socket.id}`);

    // ---- Join Room ----
    socket.on('join-room', ({ roomId, userId, username, instrument }) => {
      socket.join(roomId);
      
      roomStore.addParticipant(roomId, userId, username, instrument, socket.id);

      console.log(`[SOCKET] ${username || userId} (${instrument}) joined room ${roomId}`);

      // Notify existing members
      socket.to(roomId).emit('room-joined', { userId, username, instrument });
      
      // Send current room state to the new user
      const participants = roomStore.getRoomParticipants(roomId);
      socket.emit('room-state', participants);

      // If room has a song loaded, send it to the new joiner
      const songData = getSongData(roomId);
      if (songData) {
        socket.emit('song-loaded', songData);
      }
    });

    // ---- Practice Mode: Start/Stop Sync ----
    socket.on('practice-start', ({ roomId, startTime }) => {
      console.log(`[SOCKET] Practice started in room ${roomId}`);
      socket.to(roomId).emit('practice-start', { startTime });
    });

    socket.on('practice-stop', ({ roomId }) => {
      console.log(`[SOCKET] Practice stopped in room ${roomId}`);
      socket.to(roomId).emit('practice-stop');
    });

    // ---- Audio Stream ----
    socket.on('audio-stream', async (data) => {
      // 1. Relay audio to other users in the room (peer broadcast)
      socket.to(data.roomId).emit('audio-stream', {
        userId: data.userId,
        audioData: data.audioData
      });

      // 2. Buffer and forward to Python for AI analysis
      const analysisResult = await bufferAndAnalyze(data.userId, data.audioData);
      if (analysisResult) {
        // 3. If room has a reference song, add chord comparison data
        const songData = getSongData(data.roomId);
        if (songData && songData.chords && analysisResult.detected_chord) {
          const practiceStartTime = data.practiceStartTime || null;
          if (practiceStartTime) {
            const elapsed = (Date.now() - practiceStartTime) / 1000;
            const expectedChord = getExpectedChord(songData.chords, elapsed);
            const matchStatus = compareChords(analysisResult.detected_chord, expectedChord, songData.key);
            
            analysisResult.chordMatch = {
              expected: expectedChord,
              played: analysisResult.detected_chord,
              status: matchStatus,
              elapsed: Math.round(elapsed * 10) / 10
            };
          }
        }

        console.log(`[SOCKET] Emitting jam-feedback to room ${data.roomId} for user ${data.userId.substring(0, 6)}`);
        io.to(data.roomId).emit('jam-feedback', analysisResult);
      }
    });

    // ---- Disconnect ----
    socket.on('disconnect', () => {
      console.log(`[SOCKET] User disconnected: ${socket.id}`);
      const participant = roomStore.removeParticipant(socket.id);
      if (participant) {
        socket.to(participant.roomId).emit('user-left', { userId: participant.userId });
        clearUserBuffer(participant.userId);
      }
    });
  });
};

module.exports = { registerRoomHandlers };
