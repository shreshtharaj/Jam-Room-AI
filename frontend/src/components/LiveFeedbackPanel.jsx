import React, { useMemo } from 'react';
import './LiveFeedbackPanel.css';

/**
 * Map of major/minor keys to their diatonic chord progressions.
 */
const KEY_CHORDS = {
  'C Major': ['C', 'Dm', 'Em', 'F', 'G', 'Am'],
  'C# Major': ['C#', 'D#m', 'Fm', 'F#', 'G#', 'A#m'],
  'D Major': ['D', 'Em', 'F#m', 'G', 'A', 'Bm'],
  'D# Major': ['D#', 'Fm', 'Gm', 'G#', 'A#', 'Cm'],
  'E Major': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m'],
  'F Major': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm'],
  'F# Major': ['F#', 'G#m', 'A#m', 'B', 'C#', 'D#m'],
  'G Major': ['G', 'Am', 'Bm', 'C', 'D', 'Em'],
  'G# Major': ['G#', 'A#m', 'Cm', 'C#', 'D#', 'Fm'],
  'A Major': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m'],
  'A# Major': ['A#', 'Cm', 'Dm', 'D#', 'F', 'Gm'],
  'B Major': ['B', 'C#m', 'D#m', 'E', 'F#', 'G#m'],
  'C Minor': ['Cm', 'Ddim', 'Eb', 'Fm', 'Gm', 'Ab'],
  'C# Minor': ['C#m', 'D#dim', 'E', 'F#m', 'G#m', 'A'],
  'D Minor': ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb'],
  'D# Minor': ['D#m', 'Fdim', 'F#', 'G#m', 'A#m', 'B'],
  'E Minor': ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C'],
  'F Minor': ['Fm', 'Gdim', 'Ab', 'Bbm', 'Cm', 'Db'],
  'F# Minor': ['F#m', 'G#dim', 'A', 'Bm', 'C#m', 'D'],
  'G Minor': ['Gm', 'Adim', 'Bb', 'Cm', 'Dm', 'Eb'],
  'G# Minor': ['G#m', 'A#dim', 'B', 'C#m', 'D#m', 'E'],
  'A Minor': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F'],
  'A# Minor': ['A#m', 'Cdim', 'C#', 'D#m', 'Fm', 'F#'],
  'B Minor': ['Bm', 'C#dim', 'D', 'Em', 'F#m', 'G'],
};

/**
 * Get tempo category label from BPM value
 */
const getTempoLabel = (bpm) => {
  if (bpm <= 0) return '';
  if (bpm < 70) return 'Largo';
  if (bpm < 90) return 'Andante';
  if (bpm < 110) return 'Moderato';
  if (bpm < 140) return 'Allegro';
  if (bpm < 170) return 'Vivace';
  return 'Presto';
};

/**
 * LiveFeedbackPanel
 * Displays real-time AI analysis results in a premium dashboard.
 * 
 * Props:
 *  - feedback: { dominant_pitch, bpm, onset_strength, key, confidence, tip }
 *  - isRecording: boolean — whether the user is currently recording
 */
const LiveFeedbackPanel = ({ feedback, isRecording }) => {
  const hasFeedback = feedback && feedback.dominant_pitch;

  const energyPercent = useMemo(() => {
    if (!feedback || !feedback.onset_strength) return 0;
    return Math.min((feedback.onset_strength[1] || 0) * 100, 100);
  }, [feedback]);

  const chords = useMemo(() => {
    if (!feedback || !feedback.key || feedback.key === 'Unknown') return [];
    return KEY_CHORDS[feedback.key] || [];
  }, [feedback]);

  const tempoLabel = useMemo(() => {
    if (!feedback) return '';
    return getTempoLabel(feedback.bpm);
  }, [feedback]);

  // Waiting state — no feedback yet
  if (!hasFeedback) {
    return (
      <div className="live-feedback-panel">
        <div className="lfp-waiting">
          <div className="lfp-waiting-icon">
            {isRecording ? '🎙️' : '🎵'}
          </div>
          <div className="lfp-waiting-text">
            {isRecording
              ? <span>Analyzing your audio<span className="lfp-waiting-dots"></span></span>
              : 'Start recording to see live AI feedback'
            }
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="live-feedback-panel">
      {/* ── Current Note / Pitch ── */}
      <div className="lfp-note-display">
        <div className={`lfp-note-circle ${isRecording ? 'active' : ''}`}>
          <div className="lfp-note-inner">
            <span className="lfp-note-value">
              {feedback.dominant_pitch !== 'N/A' ? feedback.dominant_pitch.replace(/\d/, '') : '—'}
            </span>
            <span className="lfp-note-label">
              {feedback.dominant_pitch !== 'N/A' ? feedback.dominant_pitch.match(/\d/)?.[0] || '' : ''}
            </span>
          </div>
        </div>
        <div className="lfp-note-details">
          <div className="lfp-note-title">Detected Pitch</div>
          <div className="lfp-note-name">
            {feedback.dominant_pitch !== 'N/A' ? feedback.dominant_pitch : 'No pitch detected'}
          </div>
          <div className="lfp-confidence-bar">
            <div 
              className="lfp-confidence-fill" 
              style={{ width: `${(feedback.confidence || 0) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* ── BPM + Energy Metrics ── */}
      <div className="lfp-metrics-row">
        <div className="lfp-metric">
          <div className="lfp-metric-icon">🥁</div>
          <div className="lfp-metric-value">{feedback.bpm > 0 ? feedback.bpm : '—'}</div>
          <div className="lfp-metric-label">BPM</div>
          {tempoLabel && <div className="lfp-metric-sub">{tempoLabel}</div>}
        </div>
        <div className="lfp-metric">
          <div className="lfp-metric-icon">⚡</div>
          <div className="lfp-metric-value">{Math.round(energyPercent)}%</div>
          <div className="lfp-metric-label">Energy</div>
          <div className="lfp-metric-sub">
            {energyPercent > 70 ? 'High' : energyPercent > 30 ? 'Medium' : 'Low'}
          </div>
        </div>
      </div>

      {/* ── Key Display ── */}
      <div className="lfp-key-section">
        <div className="lfp-key-icon">🎼</div>
        <div className="lfp-key-info">
          <div className="lfp-key-label">Detected Key</div>
          <div className="lfp-key-value">
            {feedback.key !== 'Unknown' ? feedback.key : 'Detecting...'}
          </div>
        </div>
        <div className="lfp-key-confidence">
          {feedback.confidence ? `${Math.round(feedback.confidence * 100)}%` : '—'}
        </div>
      </div>

      {/* ── Energy Meter ── */}
      <div className="lfp-energy">
        <div className="lfp-energy-header">
          <span className="lfp-energy-label">Energy Level</span>
          <span className="lfp-energy-value">{Math.round(energyPercent)}%</span>
        </div>
        <div className="lfp-energy-track">
          <div 
            className={`lfp-energy-fill ${energyPercent > 70 ? 'high' : ''}`}
            style={{ width: `${energyPercent}%` }}
          />
        </div>
      </div>

      {/* ── Chord Suggestions ── */}
      {chords.length > 0 && (
        <div className="lfp-chords">
          <div className="lfp-chords-label">Compatible Chords</div>
          <div className="lfp-chords-list">
            {chords.map((chord, i) => (
              <span key={chord} className={`lfp-chord-tag ${i === 0 ? 'root' : ''}`}>
                {chord}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── AI Tip ── */}
      {feedback.tip && (
        <div className="lfp-tip">
          <div className="lfp-tip-icon">✨</div>
          <div className="lfp-tip-text">{feedback.tip}</div>
        </div>
      )}
    </div>
  );
};

export default LiveFeedbackPanel;
