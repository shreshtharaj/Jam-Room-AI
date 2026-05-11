import asyncio
from fastapi import APIRouter, UploadFile, File, Form
from services.audio_service import process_audio_sync, process_song_sync

router = APIRouter()

@router.post("/analyze")
async def analyze_audio(userId: str = Form(...), sampleRate: int = Form(...), audioData: UploadFile = File(...)):
    print(f"\n[ANALYZE] Received audio from user: {userId}, sampleRate: {sampleRate}, filename: {audioData.filename}")
    content = await audioData.read()
    
    # Offload the heavy synchronous audio processing to a separate thread
    result = await asyncio.to_thread(process_audio_sync, content, sampleRate, userId)
    return result

@router.post("/analyze-song")
async def analyze_song(audioData: UploadFile = File(...)):
    print(f"\n[SONG] Received song for analysis: {audioData.filename}")
    content = await audioData.read()
    filename = audioData.filename
    
    # Offload the heavy synchronous song analysis to a separate thread
    result = await asyncio.to_thread(process_song_sync, content, filename)
    return result
