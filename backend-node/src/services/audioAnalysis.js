/**
 * Audio Analysis Service
 * Batches raw audio chunks from users and forwards them
 * to the Python Feedback Module (FastAPI + Librosa) for analysis.
 *
 * KEY INSIGHT: MediaRecorder outputs WebM container chunks where ONLY the
 * first chunk contains the valid EBML/Segment header (init segment).
 * Subsequent chunks are bare Cluster data. We must prepend the init segment
 * to every batch we send to Python to produce a valid WebM file.
 */

const axios = require('axios');
const FormData = require('form-data');

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || 'http://localhost:8002';
const CHUNKS_BEFORE_ANALYSIS = 5;       // ~1.25 seconds at 250ms per chunk
const MAX_BUFFER_BYTES = 2 * 1024 * 1024; // Reset buffer after ~2MB to prevent timeouts

// Per-socket audio buffer store
const userAudioBuffers = {};

/**
 * Ensure audioData is a proper Node.js Buffer regardless of
 * what format Socket.io delivers.
 */
const toBuffer = (audioData) => {
  if (Buffer.isBuffer(audioData)) return audioData;
  if (audioData instanceof ArrayBuffer) return Buffer.from(audioData);
  if (audioData instanceof Uint8Array) return Buffer.from(audioData);
  if (typeof audioData === 'object' && audioData.type === 'Buffer' && Array.isArray(audioData.data)) {
    return Buffer.from(audioData.data);
  }
  return Buffer.from(audioData);
};

/**
 * Buffers an incoming audio chunk and triggers analysis
 * once enough chunks have accumulated.
 *
 * Uses cumulative buffering (required for valid WebM) but resets
 * the buffer when it exceeds MAX_BUFFER_BYTES to prevent timeouts.
 */
const bufferAndAnalyze = async (userId, audioData) => {
  if (!userId || !audioData) return null;

  if (!userAudioBuffers[userId]) {
    userAudioBuffers[userId] = { chunks: [], totalCount: 0, totalBytes: 0 };
  }

  const chunk = toBuffer(audioData);
  const store = userAudioBuffers[userId];

  store.chunks.push(chunk);
  store.totalCount++;
  store.totalBytes += chunk.length;

  // If buffer is getting too large, reset — keep only the latest init segment
  // (first chunk of next recording cycle will be a fresh init segment)
  if (store.totalBytes > MAX_BUFFER_BYTES) {
    console.log(`[AUDIO] User ${userId.substring(0, 6)}: buffer reset (${store.totalBytes} bytes exceeded limit)`);
    store.chunks = [chunk]; // Start fresh from current chunk
    store.totalBytes = chunk.length;
  }

  console.log(`[AUDIO] User ${userId.substring(0, 6)}: chunk #${store.totalCount} (${chunk.length} bytes, buffer: ${store.totalBytes} bytes)`);

  // Trigger analysis every CHUNKS_BEFORE_ANALYSIS chunks
  if (store.totalCount % CHUNKS_BEFORE_ANALYSIS !== 0) {
    return null;
  }

  // Build a cumulative WebM stream from all buffered chunks
  const bufferToAnalyze = Buffer.concat(store.chunks);

  console.log(`[AUDIO] User ${userId.substring(0, 6)}: sending ${bufferToAnalyze.length} bytes to Python`);

  try {
    const formData = new FormData();
    formData.append('userId', userId);
    formData.append('sampleRate', '44100');
    formData.append('audioData', bufferToAnalyze, {
      filename: 'audio.webm',
      contentType: 'audio/webm'
    });

    const response = await axios.post(
      `${PYTHON_BACKEND_URL}/api/v1/analyze`,
      formData,
      { 
        headers: formData.getHeaders(),
        timeout: 30000 // 30 second timeout — first analysis can be slow
      }
    );

    if (response.data && response.data.status === 'success') {
      console.log(`[AUDIO] User ${userId.substring(0, 6)}: analysis result:`, JSON.stringify(response.data.data));
      return response.data.data;
    }
    console.log(`[AUDIO] User ${userId.substring(0, 6)}: analysis returned non-success:`, response.data);
    return null;
  } catch (err) {
    console.error(`[AUDIO ERROR] User ${userId.substring(0, 6)}: ${err.message}`);
    if (err.response) {
      console.error(`[AUDIO ERROR] Response status: ${err.response.status}, data:`, err.response.data);
    }
    return null;
  }
};

/**
 * Cleans up buffers for a disconnected user.
 */
const clearUserBuffer = (userId) => {
  delete userAudioBuffers[userId];
};

module.exports = { bufferAndAnalyze, clearUserBuffer };
