import numpy as np
import librosa

# Standard pitch classes
PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

# Krumhansl-Schmuckler key profiles
MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

class AIFeedbackService:
    @staticmethod
    def detect_key(y, sr):
        """
        Detect the musical key of an audio signal using chroma features
        and the Krumhansl-Schmuckler algorithm.
        """
        if len(y) == 0:
            return "Unknown", 0.0

        chromagram = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=24)
        chroma_vals = np.sum(chromagram, axis=1)
        
        if np.sum(chroma_vals) > 0:
            chroma_vals = chroma_vals / np.sum(chroma_vals)
        else:
            return "Unknown", 0.0
            
        best_corr = -1
        best_key = "Unknown"
        
        for i in range(12):
            shifted_major = np.roll(MAJOR_PROFILE, i)
            corr_major = np.corrcoef(chroma_vals, shifted_major)[0, 1]
            if corr_major > best_corr:
                best_corr = corr_major
                best_key = f"{PITCH_CLASSES[i]} Major"
                
            shifted_minor = np.roll(MINOR_PROFILE, i)
            corr_minor = np.corrcoef(chroma_vals, shifted_minor)[0, 1]
            if corr_minor > best_corr:
                best_corr = corr_minor
                best_key = f"{PITCH_CLASSES[i]} Minor"
                
        confidence = max(0.0, min(1.0, (best_corr + 1) / 2))
        return best_key, round(confidence, 2)

    @staticmethod
    def generate_tip(pitch, bpm, energy, key="Unknown", detected_chord="N/A"):
        """
        Generate a human-readable musical suggestion based on extracted features.
        Now more intelligent and context-aware.
        """
        if pitch == "N/A" and energy < 0.1:
            return "Waiting for clearer audio... Try playing a bit louder."
            
        tips = []
        
        # Harmony & Chord tips
        if detected_chord != "N/A" and detected_chord != "Unknown":
            tips.append(f"Holding a solid {detected_chord}. Try an arpeggio run.")
        elif key != "Unknown" and confidence_check(energy):
            tips.append(f"Detected key: {key}. Explore its pentatonic scale.")
        elif pitch != "N/A":
            tips.append(f"Strong fundamental at {pitch}. Lock into this root note.")
            
        # Rhythm & Energy tips
        if bpm > 140:
            tips.append("High energy tempo! Keep the rhythm tight and punchy.")
        elif bpm < 80 and bpm > 0:
            tips.append("Slow, steady groove. Focus on the pocket and feel.")
        elif energy > 0.8:
            tips.append("Intense energy! Bring it down for dynamic contrast.")
        else:
            tips.append("Solid mid-tempo groove. Follow the drum's downbeat.")
            
        return tips[0] if tips else "Keep jamming! Sounds good."

def confidence_check(energy):
    return energy > 0.3
