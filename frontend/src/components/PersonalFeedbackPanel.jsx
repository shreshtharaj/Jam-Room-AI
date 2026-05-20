import React, { useMemo } from 'react';
import './PersonalFeedbackPanel.css';

// --- Constants ---

const KEY_CHORDS = {
  'C Major': ['C', 'Dm', 'Em', 'F', 'G', 'Am'],
  'D Major': ['D', 'Em', 'F#m', 'G', 'A', 'Bm'],
  'E Major': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m'],
  'F Major': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm'],
  'G Major': ['G', 'Am', 'Bm', 'C', 'D', 'Em'],
  'A Major': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m'],
  'B Major': ['B', 'C#m', 'D#m', 'E', 'F#', 'G#m'],
  'A Minor': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F'],
  'E Minor': ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C'],
  'D Minor': ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb'],
  'G Minor': ['Gm', 'Adim', 'Bb', 'Cm', 'Dm', 'Eb'],
};

const INSTRUMENT_CONFIG = {
  Guitar: { emoji: '🎸', accent: '#f59e0b', label: 'Guitarist' },
  Vocals: { emoji: '🎤', accent: '#ec4899', label: 'Vocalist' },
  Bass:   { emoji: '🎸', accent: '#8b5cf6', label: 'Bassist' },
  Drums:  { emoji: '🥁', accent: '#ef4444', label: 'Drummer' },
  Keys:   { emoji: '🎹', accent: '#06b6d4', label: 'Keyboardist' },
};

const CHORD_STATUS_CONFIG = {
  perfect: { label: 'Perfect ✓',  color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  good:    { label: 'Close ≈',    color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  'off-key': { label: 'Off Key ✗', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
  unknown: { label: 'Detecting…', color: 'var(--text-muted)', bg: 'rgba(255,255,255,0.05)' },
};

// --- Tip generator (instrument-aware) ---

const getInstrumentTip = (instrument, feedback) => {
  if (!feedback) return 'Start recording to see your feedback.';
  const { dominant_pitch, detected_chord, bpm, key, onset_strength, chordMatch } = feedback;
  const energy = onset_strength?.[1] || 0;

  switch (instrument) {
    case 'Guitar':
    case 'Keys': {
      if (chordMatch?.status === 'off-key')
        return `Expected ${chordMatch.expected} — you're on ${chordMatch.played}. Adjust your fingering.`;
      if (chordMatch?.status === 'perfect')
        return `Nailing the ${chordMatch.played} chord! Keep that timing tight.`;
      if (energy < 0.18)
        return 'Play with more attack for stronger tone detection.';
      if (detected_chord && detected_chord !== 'N/C')
        return `${detected_chord} detected in ${key || 'unknown key'}. Try chord extensions for colour.`;
      return 'Keep playing — the AI is detecting your chords!';
    }
    case 'Vocals': {
      if (dominant_pitch === 'N/A')
        return 'Sing closer to the mic for clearer pitch detection.';
      if (energy < 0.15)
        return 'Project more — your voice needs more volume for accurate analysis.';
      return `Singing ${dominant_pitch} in ${key || 'unknown key'}. Stay centred on the root note!`;
    }
    case 'Bass': {
      if (bpm > 0 && energy > 0.3)
        return `Locked in at ${Math.round(bpm)} BPM. Stay tight with the kick drum!`;
      return `Root note: ${dominant_pitch || 'detecting…'}. Follow the chord changes closely.`;
    }
    case 'Drums': {
      if (energy > 0.7) return `High energy at ${Math.round(bpm)} BPM! Keep that groove consistent.`;
      if (energy < 0.2)  return 'Hit harder or move the mic closer for better detection.';
      return `Tempo: ${Math.round(bpm)} BPM. Focus on keeping kick and snare tight.`;
    }
    default:
      return feedback.tip || 'Keep playing for personalised feedback!';
  }
};

// --- Sub-panels per instrument ---

const ChordPanel = ({ feedback, instrument }) => {
  const chord     = feedback?.detected_chord;
  const chordMatch = feedback?.chordMatch;
  const key       = feedback?.key;
  const energy    = feedback?.onset_strength?.[1] || 0;
  const confidence = feedback?.chord_confidence || 0;
  const compatChords = useMemo(() => (key && KEY_CHORDS[key]) ? KEY_CHORDS[key] : [], [key]);

  const status = chordMatch?.status || 'unknown';
  const statusCfg = CHORD_STATUS_CONFIG[status] || CHORD_STATUS_CONFIG.unknown;

  return (
    <div className="pfp-body">
      {/* Main chord display */}
      <div className="pfp-main-metric">
        <div className="pfp-metric-label">Chord Detected</div>
        <div className="pfp-metric-value chord">
          {chord && chord !== 'N/C' ? chord : '—'}
        </div>
        {chord && chord !== 'N/C' && (
          <div className="pfp-confidence-bar">
            <div className="pfp-conf-fill" style={{ width: `${Math.round(confidence * 100)}%` }} />
          </div>
        )}
      </div>

      {/* Chord match status (practice mode) */}
      {chordMatch && (
        <div className="pfp-match-badge" style={{ color: statusCfg.color, background: statusCfg.bg }}>
          <span className="pfp-match-label">{statusCfg.label}</span>
          {chordMatch.status !== 'perfect' && chordMatch.expected && (
            <span className="pfp-match-expected">Expected: {chordMatch.expected}</span>
          )}
        </div>
      )}

      {/* Key + energy row */}
      <div className="pfp-stats-row">
        <div className="pfp-stat">
          <div className="pfp-stat-val">{key && key !== 'Unknown' ? key : '—'}</div>
          <div className="pfp-stat-lbl">Key</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{Math.round(energy * 100)}%</div>
          <div className="pfp-stat-lbl">Energy</div>
        </div>
      </div>

      {/* Compatible chords */}
      {compatChords.length > 0 && (
        <div className="pfp-compat">
          <div className="pfp-compat-label">In-key chords</div>
          <div className="pfp-compat-chips">
            {compatChords.map((c, i) => (
              <span
                key={c}
                className={`pfp-chip ${chord && c.replace(/m$/, '') === chord.replace(/m$/, '') ? 'active' : ''}`}
                style={i === 0 ? { borderColor: 'rgba(255,255,255,0.35)' } : {}}
              >
                {c}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const VocalsPanel = ({ feedback }) => {
  const pitch  = feedback?.dominant_pitch;
  const key    = feedback?.key;
  const energy = feedback?.onset_strength?.[1] || 0;
  const bpm    = feedback?.bpm || 0;

  return (
    <div className="pfp-body">
      <div className="pfp-main-metric">
        <div className="pfp-metric-label">Note Detected</div>
        <div className="pfp-metric-value note">
          {pitch && pitch !== 'N/A' ? pitch : '—'}
        </div>
      </div>

      <div className="pfp-stats-row">
        <div className="pfp-stat">
          <div className="pfp-stat-val">{key && key !== 'Unknown' ? key : '—'}</div>
          <div className="pfp-stat-lbl">Key</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{Math.round(energy * 100)}%</div>
          <div className="pfp-stat-lbl">Volume</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{bpm > 0 ? Math.round(bpm) : '—'}</div>
          <div className="pfp-stat-lbl">BPM</div>
        </div>
      </div>

      {/* Volume / projection bar */}
      <div className="pfp-energy-row">
        <span className="pfp-energy-lbl">Projection</span>
        <div className="pfp-energy-track">
          <div
            className={`pfp-energy-fill ${energy > 0.6 ? 'high' : energy < 0.2 ? 'low' : ''}`}
            style={{ width: `${Math.round(energy * 100)}%` }}
          />
        </div>
        <span className="pfp-energy-pct">{Math.round(energy * 100)}%</span>
      </div>
    </div>
  );
};

const BassPanel = ({ feedback }) => {
  const pitch  = feedback?.dominant_pitch;
  const chord  = feedback?.detected_chord;
  const key    = feedback?.key;
  const bpm    = feedback?.bpm || 0;
  const energy = feedback?.onset_strength?.[1] || 0;

  // Root note = first character(s) of chord before lowercase
  const rootNote = chord && chord !== 'N/C'
    ? chord.match(/^[A-G][#b]?/)?.[0]
    : (pitch && pitch !== 'N/A' ? pitch.replace(/\d/, '') : null);

  return (
    <div className="pfp-body">
      <div className="pfp-main-metric">
        <div className="pfp-metric-label">Root Note</div>
        <div className="pfp-metric-value note">
          {rootNote || '—'}
        </div>
      </div>

      <div className="pfp-stats-row">
        <div className="pfp-stat">
          <div className="pfp-stat-val">{key && key !== 'Unknown' ? key : '—'}</div>
          <div className="pfp-stat-lbl">Key</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{bpm > 0 ? Math.round(bpm) : '—'}</div>
          <div className="pfp-stat-lbl">BPM</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{Math.round(energy * 100)}%</div>
          <div className="pfp-stat-lbl">Groove</div>
        </div>
      </div>

      <div className="pfp-energy-row">
        <span className="pfp-energy-lbl">Groove</span>
        <div className="pfp-energy-track">
          <div
            className={`pfp-energy-fill ${energy > 0.6 ? 'high' : energy < 0.2 ? 'low' : ''}`}
            style={{ width: `${Math.round(energy * 100)}%` }}
          />
        </div>
        <span className="pfp-energy-pct">{Math.round(energy * 100)}%</span>
      </div>
    </div>
  );
};

const DrumsPanel = ({ feedback }) => {
  const bpm    = feedback?.bpm || 0;
  const energy = feedback?.onset_strength?.[1] || 0;
  const maxOnset = feedback?.onset_strength?.[2] || 0;

  const tempoLabel = bpm <= 0 ? '—'
    : bpm < 70  ? 'Largo'
    : bpm < 90  ? 'Andante'
    : bpm < 110 ? 'Moderato'
    : bpm < 140 ? 'Allegro'
    : bpm < 170 ? 'Vivace'
    : 'Presto';

  return (
    <div className="pfp-body">
      <div className="pfp-main-metric">
        <div className="pfp-metric-label">Tempo</div>
        <div className="pfp-metric-value bpm">
          {bpm > 0 ? Math.round(bpm) : '—'}
          {bpm > 0 && <span className="pfp-bpm-unit">BPM</span>}
        </div>
        {bpm > 0 && <div className="pfp-tempo-label">{tempoLabel}</div>}
      </div>

      <div className="pfp-stats-row">
        <div className="pfp-stat">
          <div className="pfp-stat-val">{Math.round(energy * 100)}%</div>
          <div className="pfp-stat-lbl">Avg Energy</div>
        </div>
        <div className="pfp-stat">
          <div className="pfp-stat-val">{Math.min(100, Math.round((maxOnset / 20) * 100))}%</div>
          <div className="pfp-stat-lbl">Peak Hit</div>
        </div>
      </div>

      <div className="pfp-energy-row">
        <span className="pfp-energy-lbl">Energy</span>
        <div className="pfp-energy-track">
          <div
            className={`pfp-energy-fill ${energy > 0.6 ? 'high' : energy < 0.2 ? 'low' : ''}`}
            style={{ width: `${Math.round(energy * 100)}%` }}
          />
        </div>
        <span className="pfp-energy-pct">{Math.round(energy * 100)}%</span>
      </div>
    </div>
  );
};

// --- Main Component ---

/**
 * PersonalFeedbackPanel
 * Shows live instrument-specific AI feedback visible ONLY to the local user.
 *
 * Props:
 *   instrument   — 'Guitar' | 'Vocals' | 'Bass' | 'Drums' | 'Keys'
 *   localFeedback — latest feedback object for the local user (from allFeedback[localUserId])
 *   isRecording  — boolean
 *   username     — local user's display name
 */
const PersonalFeedbackPanel = ({ instrument, localFeedback, isRecording, username }) => {
  const config = INSTRUMENT_CONFIG[instrument] || INSTRUMENT_CONFIG.Guitar;
  const tip    = useMemo(() => getInstrumentTip(instrument, localFeedback), [instrument, localFeedback]);

  const renderBody = () => {
    switch (instrument) {
      case 'Guitar':
      case 'Keys':
        return <ChordPanel feedback={localFeedback} instrument={instrument} />;
      case 'Vocals':
        return <VocalsPanel feedback={localFeedback} />;
      case 'Bass':
        return <BassPanel feedback={localFeedback} />;
      case 'Drums':
        return <DrumsPanel feedback={localFeedback} />;
      default:
        return <ChordPanel feedback={localFeedback} instrument={instrument} />;
    }
  };

  return (
    <div className="personal-feedback-panel glass-panel" style={{ '--pfp-accent': config.accent }}>
      {/* Header */}
      <div className="pfp-header">
        <div className="pfp-header-left">
          <span className="pfp-emoji">{config.emoji}</span>
          <div className="pfp-header-info">
            <span className="pfp-title">Your Performance</span>
            <span className="pfp-subtitle">{username || 'You'} · {config.label}</span>
          </div>
        </div>
        <div className={`pfp-live-dot ${isRecording && localFeedback ? 'active' : ''}`} />
      </div>

      {/* Waiting state */}
      {!isRecording && (
        <div className="pfp-waiting">
          <span>Start recording to see your personal feedback</span>
        </div>
      )}

      {isRecording && !localFeedback && (
        <div className="pfp-waiting">
          <span className="pfp-dots">Analysing<span className="dot-anim" /></span>
        </div>
      )}

      {/* Instrument body */}
      {isRecording && localFeedback && renderBody()}

      {/* Personal AI tip */}
      {isRecording && localFeedback && (
        <div className="pfp-tip">
          <span className="pfp-tip-icon">💡</span>
          <span className="pfp-tip-text">{tip}</span>
        </div>
      )}
    </div>
  );
};

export default PersonalFeedbackPanel;
