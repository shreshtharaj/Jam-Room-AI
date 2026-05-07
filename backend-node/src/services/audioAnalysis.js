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
const CHUNKS_BEFORE_ANALYSIS = 5; // ~1.25 seconds at 250ms per chunk
const MAX_WINDOW_CHUNKS = 40;     // Keep init + last ~10 seconds of audio max

// Per-socket audio buffer store
// Each entry: { initSegment: Buffer|null, chunks: Buffer[] }
const userAudioBuffers = {};

/**
 * Ensure audioData is a proper Node.js Buffer regardless of
 * what format Socket.io delivers (Buffer, ArrayBuffer, Uint8Array,
 * or the serialized { type: 'Buffer', data: [...] } object).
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
 * Uses a sliding window approach: keeps the init segment (first chunk
 * with WebM EBML headers) + the most recent MAX_WINDOW_CHUNKS to keep
 * the payload size manageable during long sessions.
 *
 * @param {string} userId - The socket/user ID
 * @param {*} audioData - Raw audio chunk (webm/opus)
 * @returns {object|null} Analysis result from Python, or null if still buffering
 */
const bufferAndAnalyze = async (userId, audioData) => {
  if (!userId || !audioData) return null;

  if (!userAudioBuffers[userId]) {
    userAudioBuffers[userId] = { initSegment: null, chunks: [], totalCount: 0 };
  }

  const chunk = toBuffer(audioData);
  const store = userAudioBuffers[userId];

  // First chunk contains the WebM EBML/Segment init headers — save separately
  if (!store.initSegment) {
    store.initSegment = chunk;
  }

  store.chunks.push(chunk);
  store.totalCount++;

  // Trim to sliding window — keep init segment + recent chunks
  if (store.chunks.length > MAX_WINDOW_CHUNKS) {
    store.chunks = store.chunks.slice(-MAX_WINDOW_CHUNKS);
  }

  console.log(`[AUDIO] User ${userId.substring(0, 6)}: chunk #${store.totalCount} (${chunk.length} bytes, window: ${store.chunks.length})`);

  // Trigger analysis every CHUNKS_BEFORE_ANALYSIS chunks
  if (store.totalCount % CHUNKS_BEFORE_ANALYSIS !== 0) {
    return null;
  }

  // Build payload: init segment + recent window of chunks
  const windowChunks = store.chunks[0] === store.initSegment
    ? store.chunks
    : [store.initSegment, ...store.chunks];
  const bufferToAnalyze = Buffer.concat(windowChunks);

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
