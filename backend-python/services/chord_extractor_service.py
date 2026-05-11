"""
Chord Extractor Module
Extracts a timestamped chord progression from an audio file using
chroma features and chord template matching.

Uses librosa's Constant-Q chromagram and matches each time window
against major, minor, diminished, and augmented triad templates.
"""

import numpy as np
import librosa

# 12 pitch classes
PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

# ── Chord Templates (12-dimensional binary vectors) ──
# Each template has 1s at the pitch classes that form the triad.

def _build_templates():
    """Build chord templates for major, minor, dim, and aug triads in all 12 keys."""
    templates = {}
    # Intervals (in semitones from root):
    patterns = {
        '':    [0, 4, 7],     # Major
        'm':   [0, 3, 7],     # Minor
        'dim': [0, 3, 6],     # Diminished
        'aug': [0, 4, 8],     # Augmented
        '7':   [0, 4, 7, 10], # Dominant 7th
        'm7':  [0, 3, 7, 10], # Minor 7th
    }
    for root_idx, root_name in enumerate(PITCH_CLASSES):
        for suffix, intervals in patterns.items():
            chord_name = f"{root_name}{suffix}"
            template = np.zeros(12)
            for interval in intervals:
                template[(root_idx + interval) % 12] = 1.0
            # Normalize
            template = template / np.linalg.norm(template)
            templates[chord_name] = template
    return templates

CHORD_TEMPLATES = _build_templates()


def match_chord(chroma_vector):
    """
    Match a 12-dimensional chroma vector to the best chord template.
    
    Args:
        chroma_vector: np.array of shape (12,) — energy per pitch class
    
    Returns:
        (chord_name: str, confidence: float)
    """
    if np.sum(chroma_vector) < 0.01:
        return "N/C", 0.0  # No chord / silence
    
    # Normalize the input
    norm = np.linalg.norm(chroma_vector)
    if norm > 0:
        chroma_norm = chroma_vector / norm
    else:
        return "N/C", 0.0
    
    best_chord = "N/C"
    best_score = -1.0
    
    for chord_name, template in CHORD_TEMPLATES.items():
        # Cosine similarity (both are already normalized)
        score = np.dot(chroma_norm, template)
        if score > best_score:
            best_score = score
            best_chord = chord_name
    
    # Map score to 0-1 confidence
    confidence = max(0.0, min(1.0, best_score))
    
    return best_chord, round(confidence, 3)


def extract_chords(y, sr, window_seconds=2.0):
    """
    Extract a timestamped chord progression from an audio signal.
    
    Segments the audio into fixed-length windows and detects the
    dominant chord in each window using chroma-template matching.
    
    Args:
        y: np.array — audio time series
        sr: int — sample rate
        window_seconds: float — length of each analysis window
    
    Returns:
        list of dicts: [{ "time": float, "duration": float, "chord": str, "confidence": float }]
    """
    if len(y) == 0:
        return []
    
    total_duration = len(y) / sr
    window_samples = int(window_seconds * sr)
    chords = []
    
    for start_sample in range(0, len(y), window_samples):
        end_sample = min(start_sample + window_samples, len(y))
        segment = y[start_sample:end_sample]
        
        # Skip very short segments
        if len(segment) < sr * 0.5:
            break
        
        # Compute chromagram for this segment
        chromagram = librosa.feature.chroma_cqt(y=segment, sr=sr, bins_per_octave=24)
        
        # Average chroma across time frames in this window
        avg_chroma = np.mean(chromagram, axis=1)
        
        # Match against chord templates
        chord_name, confidence = match_chord(avg_chroma)
        
        start_time = start_sample / sr
        duration = (end_sample - start_sample) / sr
        
        chords.append({
            "time": round(start_time, 2),
            "duration": round(duration, 2),
            "chord": chord_name,
            "confidence": round(confidence, 3)
        })
    
    # Merge consecutive identical chords for cleaner timeline
    merged = []
    for chord_entry in chords:
        if merged and merged[-1]["chord"] == chord_entry["chord"]:
            # Extend previous entry
            merged[-1]["duration"] = round(merged[-1]["duration"] + chord_entry["duration"], 2)
            # Average confidence
            merged[-1]["confidence"] = round(
                (merged[-1]["confidence"] + chord_entry["confidence"]) / 2, 3
            )
        else:
            merged.append(dict(chord_entry))
    
    return merged


def analyze_full_song(y, sr):
    """
    Full song analysis: extracts chord progression, key, and BPM.
    
    Args:
        y: np.array — audio time series
        sr: int — sample rate
    
    Returns:
        dict with keys: chords, key, bpm, duration, chord_count
    """
    from services.ai_feedback_service import AIFeedbackService
    
    # Chord extraction (2-second windows)
    chords = extract_chords(y, sr, window_seconds=2.0)
    
    # Key detection
    key, key_confidence = AIFeedbackService.detect_key(y, sr)
    
    # BPM
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    bpm = float(tempo[0]) if isinstance(tempo, np.ndarray) else float(tempo)
    
    # Duration
    duration = len(y) / sr
    
    return {
        "chords": chords,
        "key": key,
        "key_confidence": round(key_confidence, 2),
        "bpm": round(bpm, 1),
        "duration": round(duration, 2),
        "chord_count": len(chords)
    }
