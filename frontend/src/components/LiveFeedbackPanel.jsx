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

const INSTRUMENT_EMOJI = {
  Guitar: '🎸', Vocals: '🎤', Bass: '🎸', Drums: '🥁', Keys: '🎹'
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
 * LiveFeedbackPanel — Unified Room-Level AI Feedback
 * 
 * Shows aggregated analysis from ALL users in the room so everyone
 * sees the same consistent feedback dashboard.
 *
 * Props:
 *  - allFeedback: { [userId]: { dominant_pitch, bpm, onset_strength, key, confidence, tip } }
 *  - participants: [{ id, name, instrument }]
 *  - isRecording: boolean
 *  - localUserId: string
 */
const LiveFeedbackPanel = ({ allFeedback = {}, participants = [], isRecording, localUserId, liveSynergy }) => {

  // Collect all active feedback entries with participant info
  const feedbackEntries = useMemo(() => {
    return Object.entries(allFeedback)
      .map(([userId, fb]) => {
        const participant = participants.find(p => p.id === userId);
        return {
          userId,
          name: participant?.name || `User ${userId.substring(0, 4)}`,
          instrument: participant?.instrument || 'Unknown',
          ...fb
        };
      })
      .filter(fb => fb.dominant_pitch); // Only include entries that have data
  }, [allFeedback, participants]);

  const hasFeedback = feedbackEntries.length > 0;

  // Aggregate room-level stats
  const roomStats = useMemo(() => {
    if (!hasFeedback) return null;

    // Average BPM across all users
    const bpms = feedbackEntries.map(f => f.bpm).filter(b => b > 0);
    const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : 0;

    // Dominant key — pick the one with highest confidence
    let bestKey = 'Unknown';
    let bestConfidence = 0;
    feedbackEntries.forEach(f => {
      if (f.key && f.key !== 'Unknown' && (f.confidence || 0) > bestConfidence) {
        bestKey = f.key;
        bestConfidence = f.confidence || 0;
      }
    });

    return { avgBpm, bestKey, bestConfidence };
  }, [feedbackEntries, hasFeedback]);

  const synergyPercent = useMemo(() => {
    if (liveSynergy) return liveSynergy.percent;
    return 0;
  }, [liveSynergy]);

  const synergyLabel = useMemo(() => {
    if (!liveSynergy) return 'Waiting...';
    if (liveSynergy.userCount < 2 && liveSynergy.mode === 'solo') return 'Solo';
    if (synergyPercent >= 80) return 'Locked In';
    if (synergyPercent >= 60) return 'In Groove';
    if (synergyPercent >= 30) return 'Getting There';
    return 'Out of Sync';
  }, [liveSynergy, synergyPercent]);

  const chords = useMemo(() => {
    if (!roomStats || !roomStats.bestKey || roomStats.bestKey === 'Unknown') return [];
    return KEY_CHORDS[roomStats.bestKey] || [];
  }, [roomStats]);

  const tempoLabel = useMemo(() => {
    if (!roomStats) return '';
    return getTempoLabel(roomStats.avgBpm);
  }, [roomStats]);

  // Pick the best tip from any user's feedback
  const bestTip = useMemo(() => {
    if (!hasFeedback) return null;
    // Prefer tips from entries with higher confidence
    const sorted = [...feedbackEntries]
      .filter(f => f.tip)
      .sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
    return sorted[0]?.tip || null;
  }, [feedbackEntries, hasFeedback]);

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

      {/* ── Per-User Pitch Cards ── */}
      <div className="lfp-user-pitches">
        {feedbackEntries.map((fb) => (
          <div key={fb.userId} className={`lfp-user-pitch-card ${fb.userId === localUserId ? 'is-local' : ''}`}>
            <div className="lfp-user-pitch-avatar">
              {INSTRUMENT_EMOJI[fb.instrument] || '🎵'}
            </div>
            <div className="lfp-user-pitch-info">
              <div className="lfp-user-pitch-name">{fb.name}</div>
              <div className="lfp-user-pitch-instrument">{fb.instrument}</div>
            </div>
            <div className="lfp-user-pitch-note">
              {fb.dominant_pitch !== 'N/A' ? fb.dominant_pitch : '—'}
            </div>
          </div>
        ))}
      </div>

      {/* ── Room BPM + Energy ── */}
      <div className="lfp-metrics-row">
        <div className="lfp-metric">
          <div className="lfp-metric-icon">🥁</div>
          <div className="lfp-metric-value">{roomStats.avgBpm > 0 ? Math.round(roomStats.avgBpm * 10) / 10 : '—'}</div>
          <div className="lfp-metric-label">Room BPM</div>
          {tempoLabel && <div className="lfp-metric-sub">{tempoLabel}</div>}
        </div>
        <div className="lfp-metric">
          <div className="lfp-metric-icon">🤝</div>
          <div className="lfp-metric-value">{liveSynergy ? `${synergyPercent}%` : '—'}</div>
          <div className="lfp-metric-label">Synergy</div>
          <div className="lfp-metric-sub">
            {synergyLabel}
          </div>
        </div>
      </div>

      {/* ── Unified Key Detection ── */}
      <div className="lfp-key-section">
        <div className="lfp-key-icon">🎼</div>
        <div className="lfp-key-info">
          <div className="lfp-key-label">Room Key</div>
          <div className="lfp-key-value">
            {roomStats.bestKey !== 'Unknown' ? roomStats.bestKey : 'Detecting...'}
          </div>
        </div>
        <div className="lfp-key-confidence">
          {roomStats.bestConfidence ? `${Math.round(roomStats.bestConfidence * 100)}%` : '—'}
        </div>
      </div>

      {/* ── Synergy Meter ── */}
      <div className="lfp-energy">
        <div className="lfp-energy-header">
          <span className="lfp-energy-label">Band Synergy</span>
          <span className="lfp-energy-value">{liveSynergy ? `${synergyPercent}%` : '—'}</span>
        </div>
        <div className="lfp-energy-track">
          <div 
            className={`lfp-energy-fill ${synergyPercent >= 70 ? 'high' : synergyPercent < 30 ? 'low' : ''}`}
            style={{ width: `${synergyPercent}%` }}
          />
        </div>
        {liveSynergy && liveSynergy.mode !== 'solo' && (
          <div className="lfp-synergy-mode">
            {liveSynergy.mode === 'practice' ? '📋 Practice Mode' : '🎶 Free Jam'}
            {liveSynergy.userCount > 1 && ` · ${liveSynergy.userCount} players`}
          </div>
        )}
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
      {bestTip && (
        <div className="lfp-tip">
          <div className="lfp-tip-icon">✨</div>
          <div className="lfp-tip-text">{bestTip}</div>
        </div>
      )}
    </div>
  );
};

export default LiveFeedbackPanel;
