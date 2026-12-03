import os
import subprocess
import tempfile
import numpy as np
import librosa
import traceback
import sys
import gc

# Find ffmpeg binary
try:
    import imageio_ffmpeg
    FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
    print(f"[INIT] Using FFmpeg: {FFMPEG_PATH}")
except ImportError:
    FFMPEG_PATH = 'ffmpeg'
    print("[INIT] imageio-ffmpeg not found, using system ffmpeg")

from services.ai_feedback_service import AIFeedbackService
from services.chord_extractor_service import match_chord, analyze_full_song

def convert_webm_to_wav(webm_path, wav_path):
    """Convert WebM/Opus audio to WAV using ffmpeg so librosa can read it."""
    result = subprocess.run(
        [FFMPEG_PATH, '-y', '-i', webm_path, '-ar', '44100', '-ac', '1', wav_path],
        capture_output=True,
        text=True,
        timeout=15
    )
    if result.returncode != 0:
        error_lines = [l for l in result.stderr.strip().split('\n') 
                      if l.strip() and not l.strip().startswith(('ffmpeg version', 'built with', 'configuration:', 'lib'))]
        error_msg = '\n'.join(error_lines[-3:]) if error_lines else result.stderr[-300:]
        print(f"[FFMPEG ERROR] {error_msg}")
        raise RuntimeError(f"FFmpeg conversion failed: {error_msg}")
    print(f"[FFMPEG] Converted {webm_path} -> {wav_path}")
    return wav_path

def process_audio_sync(content: bytes, sampleRate: int, userId: str) -> dict:
    tmp_webm = None
    tmp_wav = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as tmp:
            tmp.write(content)
            tmp_webm = tmp.name
        
        tmp_wav = tmp_webm.replace('.webm', '.wav')
        convert_webm_to_wav(tmp_webm, tmp_wav)
        
        y, sr = librosa.load(tmp_wav, sr=sampleRate)
        
        # Guard: reject empty or silent buffers before any DSP
        if len(y) < 2048:
            return {
                "status": "success",
                "data": {
                    "userId": userId,
                    "dominant_pitch": "N/A",
                    "bpm": 0,
                    "onset_strength": [0, 0, 0],
                    "key": "Unknown",
                    "confidence": 0.0,
                    "tip": "Waiting for clearer audio... Try playing a bit louder."
                }
            }
        
        peak_amplitude = float(np.max(np.abs(y)))
        if peak_amplitude < 0.005:  # True silence — avoid wasting CPU on DSP
            return {
                "status": "success",
                "data": {
                    "userId": userId,
                    "dominant_pitch": "N/A",
                    "bpm": 0,
                    "onset_strength": [0, 0, 0],
                    "key": "Unknown",
                    "confidence": 0.0,
                    "tip": "Silence detected. Start playing when ready!"
                }
            }

        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        raw_bpm = float(tempo[0]) if isinstance(tempo, np.ndarray) else float(tempo)
        # Clamp BPM to physically realistic musical range.
        # Librosa can return doubled/halved tempos or garbage on short clips.
        bpm = raw_bpm if 40.0 <= raw_bpm <= 220.0 else 0.0
        
        f0 = librosa.yin(y, fmin=librosa.note_to_hz('C2'), fmax=librosa.note_to_hz('C7'))
        # YIN can produce voiced frames with very high confidence near 0 Hz — filter those
        valid_f0 = f0[(f0 > 50) & (f0 < 4200)]
        if len(valid_f0) > 0:
            median_f0 = float(np.median(valid_f0))
            pitch = librosa.hz_to_note(median_f0)
        else:
            pitch = "N/A"
            
        onset_env = librosa.onset.onset_strength(y=y, sr=sr)
        if len(onset_env) == 0:
            max_onset = 0.0
            avg_onset = 0.0
        else:
            max_onset = float(np.max(onset_env))
            avg_onset = float(np.mean(onset_env))
        
        # Logarithmic energy scaling — rationale:
        # onset_strength values typically fall 0–20 for normal playing,
        # spikes can reach 50+ for hard hits. log1p(x)/log1p(20) maps:
        #   silence (0) → 0%, soft (2) → ~22%, moderate (8) → ~53%, loud (20) → 100%
        # This is more perceptually linear than linear scaling.
        LOG_SCALE_MAX = 20.0  # Chosen as practical ceiling for typical musical onset peaks
        log_denom = np.log1p(LOG_SCALE_MAX)  # ~3.04, never zero
        energy_score = min(np.log1p(max_onset) / log_denom, 1.0)
        # Final NaN/Inf guard
        if not np.isfinite(energy_score):
            energy_score = 0.0

        key, confidence = AIFeedbackService.detect_key(y, sr)
        
        chromagram = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=24)
        avg_chroma = np.mean(chromagram, axis=1)
        detected_chord, chord_confidence = match_chord(avg_chroma)
        
        if chord_confidence < 0.4:
            detected_chord = "N/C"

        tip = AIFeedbackService.generate_tip(pitch, bpm, energy_score, key, detected_chord)

        return {
            "status": "success",
            "data": {
                "userId": userId,
                "dominant_pitch": pitch,
                "bpm": round(bpm, 1),
                "onset_strength": [round(avg_onset, 3), round(energy_score, 3), round(max_onset, 3)],
                "key": key,
                "confidence": confidence,
                "detected_chord": detected_chord,
                "chord_confidence": chord_confidence,
                "tip": tip
            }
        }
    except Exception as e:
        print(f"[ANALYZE ERROR] {e}")
        print(traceback.format_exc())
        return {"status": "error", "message": str(e)}
    finally:
        # Explicitly free audio arrays from memory — prevents OOM accumulation
        try:
            del y
        except NameError:
            pass
        gc.collect()
        for path in [tmp_webm, tmp_wav]:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass

def process_song_sync(content: bytes, filename: str) -> dict:
    tmp_input = None
    tmp_wav = None
    try:
        ext = os.path.splitext(filename or 'audio.mp3')[1] or '.mp3'
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(content)
            tmp_input = tmp.name

        audio_path = tmp_input
        if ext.lower() not in ('.wav', '.wave'):
            tmp_wav = f'{tmp_input}.wav'
            convert_webm_to_wav(tmp_input, tmp_wav)
            audio_path = tmp_wav
        
        y, sr = librosa.load(audio_path, sr=22050)
        
        result = analyze_full_song(y, sr)
        
        return {"status": "success", "data": result}
    except Exception as e:
        print(f"[SONG ERROR] {e}")
        print(traceback.format_exc())
        return {"status": "error", "message": str(e)}
    finally:
        # Explicitly free song audio array — full songs are large, release immediately
        try:
            del y
        except NameError:
            pass
        gc.collect()
        for path in [tmp_input, tmp_wav]:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
