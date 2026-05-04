/**
 * Audio Analysis Service
 * Batches raw audio chunks from users and forwards them
 * to the Python Feedback Module (FastAPI + Librosa) for analysis.
 */

const axios = require('axios');
const FormData = require('form-data');

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || 'http://localhost:8002';
const CHUNKS_BEFORE_ANALYSIS = 8; // ~2 seconds at 250ms per chunk

// Per-socket audio buffer store
const userAudioBuffers = {};

/**
 * Buffers an incoming audio chunk and triggers analysis
 * once enough chunks have accumulated (~2 seconds).
 *
 * @param {string} userId - The socket/user ID
 * @param {Buffer} audioData - Raw audio chunk (webm/opus)
 * @returns {object|null} Analysis result from Python, or null if still buffering
 */
const bufferAndAnalyze = async (userId, audioData) => {
  if (!userAudioBuffers[userId]) {
    userAudioBuffers[userId] = [];
  }
  userAudioBuffers[userId].push(audioData);

  // Not enough chunks yet — keep buffering
  if (userAudioBuffers[userId].length < CHUNKS_BEFORE_ANALYSIS) {
    return null;
  }

  // Concatenate buffered chunks and reset
  const bufferToAnalyze = Buffer.concat(userAudioBuffers[userId]);
  userAudioBuffers[userId] = [];

  try {
    const formData = new FormData();
    formData.append('userId', userId);
    formData.append('sampleRate', 44100);
    formData.append('audioData', bufferToAnalyze, {
      filename: 'audio.webm',
      contentType: 'audio/webm'
    });

    const response = await axios.post(
      `${PYTHON_BACKEND_URL}/api/v1/analyze`,
      formData,
      { headers: formData.getHeaders() }
    );

    if (response.data && response.data.status === 'success') {
      return response.data.data;
    }
    return null;
  } catch (err) {
    console.error('Error forwarding audio to Python backend:', err.message);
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
