import React, { useMemo } from 'react';
import './SessionSummary.css';

const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const INSTRUMENT_EMOJI = {
  'Guitar': '🎸', 'Bass': '🎸', 'Vocals': '🎤',
  'Drums': '🥁', 'Keys': '🎹', 'Unknown': '🎵'
};

const INSTRUMENT_ACCENT = {
  Guitar: '#f59e0b', Vocals: '#ec4899', Bass: '#8b5cf6',
  Drums: '#ef4444', Keys: '#06b6d4',
};

/** Letter grade from 0–100 accuracy score */
const getGrade = (score) => {
  if (score >= 90) return { letter: 'S', color: '#ffd700', label: 'Outstanding' };
  if (score >= 75) return { letter: 'A', color: '#22c55e', label: 'Excellent' };
  if (score >= 55) return { letter: 'B', color: '#3b82f6', label: 'Good' };
  if (score >= 35) return { letter: 'C', color: '#f59e0b', label: 'Keep Practising' };
  return           { letter: 'D', color: '#ef4444', label: 'Needs Work' };
};

/**
 * Generate a personalised written review for the local user
 * based on their instrument and session stats.
 */
const generatePersonalReview = (instrument, localStats, feedbackHistory, songData) => {
  const name = localStats?.username || 'You';

  // ---- Guitar / Keys ----
  if (instrument === 'Guitar' || instrument === 'Keys') {
    if (!localStats || localStats.total === 0) {
      return `${name}, the AI couldn't collect enough chord data this session. Try playing more continuously next time!`;
    }
    const { accuracy, perfect, good, offKey, total, topMissed } = localStats;
    const topMissedStr = topMissed?.length > 0
      ? topMissed.slice(0, 2).map(m => `${m.chord}`).join(' and ')
      : null;
    if (accuracy >= 85) {
      return `Outstanding session, ${name}! You hit ${perfect} perfect chord matches out of ${total} — that's elite-level accuracy. ${topMissedStr ? `The only chords that slipped were ${topMissedStr}; worth a quick run-through.` : 'Your chord changes were locked in throughout.'}`;
    }
    if (accuracy >= 65) {
      return `Solid session, ${name}. You nailed ${perfect} chords perfectly and had ${good} close matches. ${topMissedStr ? `Focus on the ${topMissedStr} transition in your next practice — that's where most of the ${offKey} misses happened.` : 'Keep refining those transitions.'}`;
    }
    if (accuracy >= 40) {
      return `You're getting there, ${name}. ${offKey} chord misses this session — ${topMissedStr ? `mostly on ${topMissedStr}` : 'spread across a few chords'}. Try slow-practice drills, then gradually build up tempo.`;
    }
    return `Keep at it, ${name}! Chord accuracy was low this session, but that's what practice is for. ${topMissedStr ? `Start by mastering ${topMissedStr} in isolation before playing them in context.` : 'Break each chord change into smaller steps.'}`;
  }

  // ---- Vocals ----
  if (instrument === 'Vocals') {
    const pitches = feedbackHistory
      .filter(f => f.dominant_pitch && f.dominant_pitch !== 'N/A')
      .map(f => f.dominant_pitch);
    const energies = feedbackHistory.map(f => f.onset_strength?.[1] || 0);
    const avgEnergy = energies.length > 0 ? energies.reduce((a, b) => a + b, 0) / energies.length : 0;
    const uniqueNotes = [...new Set(pitches)].length;
    if (pitches.length === 0) {
      return `${name}, the AI had trouble detecting your pitch. Make sure you're singing directly into the mic and projecting clearly.`;
    }
    if (avgEnergy >= 0.5) {
      return `Great projection, ${name}! The AI detected a range of ${uniqueNotes} distinct notes throughout your session. Your volume and energy levels were strong — focus next on staying precisely centred on each note for cleaner intonation.`;
    }
    if (avgEnergy >= 0.25) {
      return `Decent vocal performance, ${name}. ${uniqueNotes} notes detected across your session. Project a bit more from the diaphragm — the analysis will be sharper and your tone will carry further.`;
    }
    return `${name}, your vocal volume was on the quieter side this session. Try projecting more and make sure the mic is close enough. ${uniqueNotes > 0 ? `Still detected ${uniqueNotes} distinct notes — good foundation!` : ''}`;
  }

  // ---- Bass ----
  if (instrument === 'Bass') {
    const bpms = feedbackHistory.map(f => f.bpm).filter(b => b > 0);
    const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : 0;
    const energies = feedbackHistory.map(f => f.onset_strength?.[1] || 0);
    const avgEnergy = energies.length > 0 ? energies.reduce((a, b) => a + b, 0) / energies.length : 0;
    if (avgBpm > 0 && avgEnergy > 0.3) {
      return `Tight bass work, ${name}! You held a groove around ${Math.round(avgBpm)} BPM with good energy throughout. The low-end felt consistent — keep locking in with the kick drum for maximum impact.`;
    }
    if (avgBpm > 0) {
      return `${name}, your root notes tracked well at ~${Math.round(avgBpm)} BPM. Push your attack a little more to get the groove really thumping — the bass needs to drive the band.`;
    }
    return `${name}, keep laying down that foundation. More consistent note attacks will help the AI track your bass line more accurately.`;
  }

  // ---- Drums ----
  if (instrument === 'Drums') {
    const bpms = feedbackHistory.map(f => f.bpm).filter(b => b > 0);
    const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : 0;
    const maxEnergy = Math.max(...feedbackHistory.map(f => f.onset_strength?.[1] || 0), 0);
    if (avgBpm > 0 && maxEnergy > 0.6) {
      return `Powerful session, ${name}! You drove the band at ${Math.round(avgBpm)} BPM with peak energy hitting ${Math.round(maxEnergy * 100)}%. Consistency is everything — aim to keep that tempo rock-solid on the next run.`;
    }
    if (avgBpm > 0) {
      return `Solid tempo at ${Math.round(avgBpm)} BPM, ${name}. Add more power to your hits — a stronger attack gives the whole band a better groove reference.`;
    }
    return `${name}, the AI detected rhythm patterns in your playing. Keep those beats consistent and make sure the mic can hear your kit clearly.`;
  }

  // ---- Fallback ----
  return `Great session, ${name}! Keep playing and the AI will give you deeper insights each time.`;
};

const generatePerformanceSummary = (stats) => {
  const parts = [];
  if (stats.duration > 0) parts.push(`Your jam session lasted ${formatDuration(stats.duration)}.`);
  if (stats.dominantKey && stats.dominantKey !== 'Unknown') parts.push(`You primarily played in the key of ${stats.dominantKey}.`);
  if (stats.avgBpm > 0) {
    if (stats.avgBpm < 90) parts.push(`The tempo was a relaxed ${Math.round(stats.avgBpm)} BPM — great for soulful, melodic exploration.`);
    else if (stats.avgBpm < 130) parts.push(`You kept a solid mid-tempo groove around ${Math.round(stats.avgBpm)} BPM.`);
    else parts.push(`High-energy performance at ${Math.round(stats.avgBpm)} BPM! Impressive rhythmic drive.`);
  }
  if (stats.peakEnergy > 0.7) parts.push('Energy levels peaked high — your intensity really came through!');
  else if (stats.peakEnergy > 0.3) parts.push('Good dynamic range in your performance. Try pushing the energy even higher next time!');
  if (stats.pitchRange && stats.pitchRange.length === 2) parts.push(`Your pitch range spanned from ${stats.pitchRange[0]} to ${stats.pitchRange[1]}.`);
  return parts.length > 0 ? parts.join(' ') : 'Keep jamming! The more you play, the better insights we can provide.';
};

/**
 * SessionSummary — Enhanced with individual musician reports + group synergy.
 */
const SessionSummary = ({
  feedbackHistory = [],
  sessionDuration = 0,
  chordMatchHistory = [],
  songData = null,
  practiceSummary = null,
  userAccuracies = {},
  participants = [],
  localUserId = null,
  localInstrument = 'Guitar',
  localUsername = 'You',
  onClose,
  onBackToLobby
}) => {

  const stats = useMemo(() => {
    if (!feedbackHistory.length) {
      return { duration: sessionDuration, avgBpm: 0, dominantKey: 'Unknown', pitchRange: null, peakEnergy: 0, totalAnalyses: 0 };
    }
    const bpms = feedbackHistory.map(f => f.bpm).filter(b => b > 0);
    const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : 0;
    const keyCounts = {};
    feedbackHistory.forEach(f => { if (f.key && f.key !== 'Unknown') keyCounts[f.key] = (keyCounts[f.key] || 0) + 1; });
    const dominantKey = Object.entries(keyCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
    const pitches = feedbackHistory.map(f => f.dominant_pitch).filter(p => p && p !== 'N/A');
    const pitchRange = pitches.length >= 2 ? [pitches[0], pitches[pitches.length - 1]] : pitches.length === 1 ? [pitches[0], pitches[0]] : null;
    const energies = feedbackHistory.map(f => (f.onset_strength?.[1] || 0));
    const peakEnergy = Math.max(...energies, 0);
    return { duration: sessionDuration, avgBpm, dominantKey, pitchRange, peakEnergy, totalAnalyses: feedbackHistory.length };
  }, [feedbackHistory, sessionDuration]);

  const summaryText = useMemo(() => generatePerformanceSummary(stats), [stats]);

  // Merge practice summary user stats with local userAccuracies
  const finalUserStats = useMemo(() => {
    if (practiceSummary?.userStats) return practiceSummary.userStats;
    if (Object.keys(userAccuracies).length > 0) return userAccuracies;
    return null;
  }, [practiceSummary, userAccuracies]);

  // ---- Personal review for the LOCAL user ----
  const localStats = useMemo(() => {
    if (!localUserId) return null;
    return finalUserStats?.[localUserId] || null;
  }, [finalUserStats, localUserId]);

  // Filter feedbackHistory to only the local user's entries
  const localFeedbackHistory = useMemo(() => {
    if (!localUserId) return feedbackHistory;
    return feedbackHistory.filter(f => f.userId === localUserId);
  }, [feedbackHistory, localUserId]);

  const personalReview = useMemo(() =>
    generatePersonalReview(localInstrument, localStats, localFeedbackHistory, songData),
    [localInstrument, localStats, localFeedbackHistory, songData]
  );

  const personalGrade = useMemo(() => {
    if (localStats?.accuracy != null) return getGrade(localStats.accuracy);
    // For non-chord instruments derive a rough score from energy
    const energies = localFeedbackHistory.map(f => f.onset_strength?.[1] || 0);
    if (energies.length === 0) return null;
    const avgE = energies.reduce((a, b) => a + b, 0) / energies.length;
    return getGrade(Math.round(avgE * 100));
  }, [localStats, localFeedbackHistory]);

  const accent = INSTRUMENT_ACCENT[localInstrument] || 'var(--primary)';

  const handleCopyStats = () => {
    const text = [
      '🎸 AI Jam Room Session Summary',
      `⏱️ Duration: ${formatDuration(stats.duration)}`,
      `🥁 Avg BPM: ${stats.avgBpm > 0 ? Math.round(stats.avgBpm) : 'N/A'}`,
      `🎼 Key: ${stats.dominantKey}`,
      `⚡ Peak Energy: ${Math.round(stats.peakEnergy * 100)}%`,
      stats.pitchRange ? `🎵 Pitch Range: ${stats.pitchRange[0]} → ${stats.pitchRange[1]}` : '',
      practiceSummary ? `\n🎯 Group Synergy: ${practiceSummary.synergyPercent}%` : '',
      '', summaryText,
    ].filter(Boolean).join('\n');
    navigator.clipboard.writeText(text).catch(() => {});
  };

  return (
    <div className="session-summary-overlay" onClick={onClose}>
      <div className="session-summary-modal glass-panel" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="ss-header">
          <span className="ss-header-icon">🎉</span>
          <h2 className="ss-title">Session Complete</h2>
          <p className="ss-subtitle">Here's how your jam went</p>
        </div>

        {/* ── Personal Report Card (local user only) ── */}
        {personalGrade && (
          <div className="ss-personal-card" style={{ '--pr-accent': accent }}>
            <div className="ss-pr-header">
              <span className="ss-pr-emoji">{INSTRUMENT_EMOJI[localInstrument] || '🎵'}</span>
              <div className="ss-pr-info">
                <div className="ss-pr-name">{localUsername}'s Report</div>
                <div className="ss-pr-instrument">{localInstrument}</div>
              </div>
              <div className="ss-pr-grade" style={{ color: personalGrade.color, borderColor: personalGrade.color }}>
                <span className="ss-pr-grade-letter">{personalGrade.letter}</span>
                <span className="ss-pr-grade-label">{personalGrade.label}</span>
              </div>
            </div>
            <p className="ss-pr-review">{personalReview}</p>
            {/* Instrument-specific quick stats */}
            {localStats && (localInstrument === 'Guitar' || localInstrument === 'Keys') && (
              <div className="ss-pr-stats">
                <div className="ss-pr-stat">
                  <span className="ss-pr-stat-val perfect">{localStats.perfect}</span>
                  <span className="ss-pr-stat-lbl">Perfect</span>
                </div>
                <div className="ss-pr-stat">
                  <span className="ss-pr-stat-val good">{localStats.good}</span>
                  <span className="ss-pr-stat-lbl">Close</span>
                </div>
                <div className="ss-pr-stat">
                  <span className="ss-pr-stat-val off-key">{localStats.offKey}</span>
                  <span className="ss-pr-stat-lbl">Missed</span>
                </div>
                <div className="ss-pr-stat">
                  <span className="ss-pr-stat-val">{localStats.accuracy}%</span>
                  <span className="ss-pr-stat-lbl">Accuracy</span>
                </div>
              </div>
            )}
            {localStats?.topMissed?.length > 0 && (
              <div className="ss-pr-missed">
                <span className="ss-pr-missed-lbl">Work on: </span>
                {localStats.topMissed.map((m, i) => (
                  <span key={i} className="ss-pr-missed-chip">{m.chord}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Stats Grid */}
        <div className="ss-stats-grid">
          <div className="ss-stat">
            <div className="ss-stat-icon">⏱️</div>
            <div className="ss-stat-value">{formatDuration(stats.duration)}</div>
            <div className="ss-stat-label">Duration</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">🥁</div>
            <div className="ss-stat-value">{stats.avgBpm > 0 ? Math.round(stats.avgBpm) : '—'}</div>
            <div className="ss-stat-label">Avg BPM</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">🎼</div>
            <div className="ss-stat-value" style={{ fontSize: stats.dominantKey.length > 8 ? '1.1rem' : '1.5rem' }}>
              {stats.dominantKey !== 'Unknown' ? stats.dominantKey : '—'}
            </div>
            <div className="ss-stat-label">Dominant Key</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">⚡</div>
            <div className="ss-stat-value">{Math.round(stats.peakEnergy * 100)}%</div>
            <div className="ss-stat-label">Peak Energy</div>
          </div>
        </div>

        {/* Group Synergy Card */}
        {practiceSummary && (
          <div className="ss-synergy-card">
            <div className="ss-synergy-header">
              <span className="ss-synergy-icon">🤝</span>
              <div className="ss-synergy-info">
                <div className="ss-synergy-title">Group Synergy</div>
                <div className="ss-synergy-sub">{practiceSummary.userCount} musicians • {practiceSummary.totalSlots} chord checkpoints</div>
              </div>
              <div className={`ss-synergy-score ${practiceSummary.synergyPercent >= 75 ? 'high' : practiceSummary.synergyPercent >= 40 ? 'mid' : 'low'}`}>
                {practiceSummary.synergyPercent}%
              </div>
            </div>
            <div className="ss-synergy-bar-track">
              <div className="ss-synergy-bar-fill" style={{ width: `${practiceSummary.synergyPercent}%` }} />
            </div>
            <div className="ss-synergy-detail">
              Band played the correct chord together <strong>{practiceSummary.syncSlots}</strong> out of <strong>{practiceSummary.totalSlots}</strong> times
            </div>
          </div>
        )}

        {/* Individual Musician Report Cards */}
        {finalUserStats && Object.keys(finalUserStats).length > 0 && (
          <div className="ss-individual-section">
            <div className="ss-section-title">
              <span>👤</span> Individual Performance
            </div>
            <div className="ss-individual-grid">
              {Object.entries(finalUserStats).map(([userId, stats]) => (
                <div key={userId} className="ss-individual-card">
                  <div className="ss-ind-header">
                    <span className="ss-ind-emoji">{INSTRUMENT_EMOJI[stats.instrument] || '🎵'}</span>
                    <div className="ss-ind-info">
                      <div className="ss-ind-name">{stats.username}</div>
                      <div className="ss-ind-instrument">{stats.instrument}</div>
                    </div>
                    <div className={`ss-ind-score ${stats.accuracy >= 75 ? 'high' : stats.accuracy >= 40 ? 'mid' : 'low'}`}>
                      {stats.accuracy}%
                    </div>
                  </div>
                  
                  {/* Progress bar */}
                  <div className="ss-ind-bar">
                    <div className="ss-bar-segment perfect" style={{ width: `${stats.total > 0 ? (stats.perfect / stats.total) * 100 : 0}%` }} />
                    <div className="ss-bar-segment good" style={{ width: `${stats.total > 0 ? (stats.good / stats.total) * 100 : 0}%` }} />
                    <div className="ss-bar-segment off-key" style={{ width: `${stats.total > 0 ? (stats.offKey / stats.total) * 100 : 0}%` }} />
                  </div>
                  
                  <div className="ss-ind-counts">
                    <span className="ss-ind-count perfect">🎯 {stats.perfect}</span>
                    <span className="ss-ind-count good">👍 {stats.good}</span>
                    <span className="ss-ind-count off-key">⚠️ {stats.offKey}</span>
                  </div>

                  {/* Top missed chords */}
                  {stats.topMissed && stats.topMissed.length > 0 && (
                    <div className="ss-ind-missed">
                      <span className="ss-ind-missed-label">Most missed:</span>
                      {stats.topMissed.map((m, i) => (
                        <span key={i} className="ss-ind-missed-chord">{m.chord} ({m.count}×)</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI Performance Summary */}
        <div className="ss-ai-summary">
          <div className="ss-ai-summary-header"><span>✨</span> AI Performance Review</div>
          <div className="ss-ai-summary-text">{summaryText}</div>
        </div>

        {/* Action Buttons */}
        <div className="ss-actions">
          <button className="ss-btn secondary" onClick={handleCopyStats}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            Copy Stats
          </button>
          <button className="ss-btn primary" onClick={onBackToLobby || onClose}>
            Back to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};

export default SessionSummary;
