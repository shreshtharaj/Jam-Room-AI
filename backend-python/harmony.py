import numpy as np
import librosa

# Standard pitch classes
PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

# Krumhansl-Schmuckler key profiles
# Major profile
MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
# Minor profile
MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

def detect_key(y, sr):
    """
    Detect the musical key of an audio signal using chroma features
    and the Krumhansl-Schmuckler algorithm.
    """
    if len(y) == 0:
        return "Unknown", 0.0

    # Calculate chromagram
    chromagram = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=24)
    
    # Average chroma over time
    chroma_vals = np.sum(chromagram, axis=1)
    
    # Normalize
    if np.sum(chroma_vals) > 0:
        chroma_vals = chroma_vals / np.sum(chroma_vals)
    else:
        return "Unknown", 0.0
        
    best_corr = -1
    best_key = "Unknown"
    
    for i in range(12):
        # Correlate with major profile shifted by i
        shifted_major = np.roll(MAJOR_PROFILE, i)
        corr_major = np.corrcoef(chroma_vals, shifted_major)[0, 1]
        
        if corr_major > best_corr:
            best_corr = corr_major
            best_key = f"{PITCH_CLASSES[i]} Major"
            
        # Correlate with minor profile shifted by i
        shifted_minor = np.roll(MINOR_PROFILE, i)
        corr_minor = np.corrcoef(chroma_vals, shifted_minor)[0, 1]
        
        if corr_minor > best_corr:
            best_corr = corr_minor
            best_key = f"{PITCH_CLASSES[i]} Minor"
            
    # Normalize confidence to 0-1 range
    confidence = max(0.0, min(1.0, (best_corr + 1) / 2))
    
    return best_key, round(confidence, 2)

def generate_tip(pitch, bpm, energy, key="Unknown"):
    """
    Generate a human-readable musical suggestion based on extracted features.
    """
    if pitch == "N/A" and energy < 0.1:
        return "Waiting for clearer audio... Try playing a bit louder."
        
    tips = []
    
    # Pitch/Key tips
    if key != "Unknown":
        tips.append(f"Detected key: {key}. Try exploring its pentatonic scale.")
    elif pitch != "N/A":
        tips.append(f"Strong fundamental at {pitch}. Lock into this root note.")
        
    # Rhythm tips
    if bpm > 140:
        tips.append("High energy tempo! Keep the rhythm tight.")
    elif bpm < 80 and bpm > 0:
        tips.append("Slow, steady groove. Focus on the pocket.")
    else:
        tips.append("Solid mid-tempo groove. Follow the drum's downbeat.")
        
    # Return the most relevant tip (just picking the first one for now,
    # but could be randomized or scored in a more advanced version)
    return tips[0] if tips else "Keep jamming! Sounds good."
