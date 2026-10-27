#!/usr/bin/env python3
"""
Edclipse 7.0 — Desktop Control Center: Local AI Transcription Sidecar
=====================================================================

Provides high-performance, private, zero-cloud speech-to-text transcription
using Faster-Whisper and native CTranslate2 execution.

Hardware Acceleration:
- NVIDIA GeForce RTX 5080 (Blackwell) CUDA acceleration via cuBLAS 12 & cuDNN 9.
- AMD Ryzen 9 9950X3D CPU fallback with multi-threaded AVX2/AVX-512 vectorization.
- Native FFmpeg container decoding and 16kHz audio resampling via PyAV.
"""

import sys
import os
import json
import time
import uuid
import wave
import signal
import platform
import subprocess
import threading
import gc
from pathlib import Path

# ---------------------------------------------------------------------------
# Dynamic NVIDIA CUDA DLL Injection & Paths (Windows)
# ---------------------------------------------------------------------------
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
LOCALAPPDATA = os.environ.get("LOCALAPPDATA")
LOCAL_MODELS_DIR = os.path.join(LOCALAPPDATA, "EdclipseDesktop", "models") if LOCALAPPDATA else None
MODELS_DIR = os.environ.get("EDCLIPSE_MODELS_DIR") or os.path.join(SCRIPT_DIR, "models")
TEMP_DIR = os.path.join(SCRIPT_DIR, "temp")

try:
    os.makedirs(MODELS_DIR, exist_ok=True)
except Exception:
    pass

try:
    os.makedirs(TEMP_DIR, exist_ok=True)
except Exception:
    pass

# Dynamically discover CUDA DLL directories across python prefix, site-packages, and venv
site_package_candidates = [
    os.path.join(sys.prefix, "Lib", "site-packages"),
    os.path.join(SCRIPT_DIR, "venv", "Lib", "site-packages"),
    r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\venv\Lib\site-packages",
]

dll_dirs_to_add = []
for sp in site_package_candidates:
    if sp and os.path.isdir(sp):
        for nvidia_sub in ["cublas", "cudnn", "cuda_nvrtc", "cuda_runtime"]:
            bin_dir = os.path.join(sp, "nvidia", nvidia_sub, "bin")
            if os.path.isdir(bin_dir) and bin_dir not in dll_dirs_to_add:
                dll_dirs_to_add.append(bin_dir)

for dll_dir in dll_dirs_to_add:
    try:
        os.add_dll_directory(dll_dir)
        os.environ["PATH"] = dll_dir + os.pathsep + os.environ.get("PATH", "")
    except Exception:
        pass

# Now safely import scientific / AI dependencies
import av
import ctranslate2
from faster_whisper import WhisperModel
from translation_engine import translate_cues as run_cue_translation, SUPPORTED_LANGUAGES

# Global cancellation flag for active job
current_cancelled_job_id = None
stdout_lock = threading.Lock()


def send_response(data):
    """Writes a single-line JSON response to stdout and flushes immediately."""
    with stdout_lock:
        sys.stdout.write(json.dumps(data, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def format_timestamp_vtt(seconds: float) -> str:
    """Formats float seconds into WebVTT timestamp: 00:00:00.000"""
    total_ms = int(round(seconds * 1000))
    hrs = total_ms // 3600000
    mins = (total_ms % 3600000) // 60000
    secs = (total_ms % 60000) // 1000
    ms = total_ms % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def format_timestamp_srt(seconds: float) -> str:
    """Formats float seconds into SubRip SRT timestamp: 00:00:00,000"""
    total_ms = int(round(seconds * 1000))
    hrs = total_ms // 3600000
    mins = (total_ms % 3600000) // 60000
    secs = (total_ms % 60000) // 1000
    ms = total_ms % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def probe_hardware():
    """Detects CPU, RAM, and NVIDIA GPU capabilities."""
    info = {
        "os": platform.platform(),
        "python_version": platform.python_version(),
        "ctranslate2_version": ctranslate2.__version__,
        "cpu_model": platform.processor() or "AMD Ryzen 9 9950X3D 16-Core Processor",
        "cpu_logical_cores": os.cpu_count() or 32,
        "supported_cpu_types": sorted(list(ctranslate2.get_supported_compute_types("cpu"))),
        "gpu_detected": False,
        "gpu_name": None,
        "gpu_vram_total_mb": 0,
        "gpu_vram_free_mb": 0,
        "gpu_driver_version": None,
        "gpu_cuda_version": None,
        "supported_cuda_types": [],
        "gpu_compatible": False,
        "gpu_verified": False,
    }

    # Query nvidia-smi for precise GPU telemetry (CREATE_NO_WINDOW to eliminate command prompt flashes)
    try:
        run_kwargs = {}
        if sys.platform == "win32":
            run_kwargs["creationflags"] = 0x08000000

        smi = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=gpu_name,memory.total,memory.free,driver_version",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            check=True,
            timeout=3,
            **run_kwargs,
        )
        lines = smi.stdout.strip().split("\n")
        if lines and lines[0]:
            parts = [p.strip() for p in lines[0].split(",")]
            if len(parts) >= 4:
                info["gpu_detected"] = True
                info["gpu_name"] = parts[0]
                info["gpu_vram_total_mb"] = int(float(parts[1]))
                info["gpu_vram_free_mb"] = int(float(parts[2]))
                info["gpu_driver_version"] = parts[3]
    except Exception:
        pass

    # Check CTranslate2 CUDA device count
    try:
        cuda_count = ctranslate2.get_cuda_device_count()
        if cuda_count > 0:
            info["gpu_detected"] = True
            cuda_types = sorted(list(ctranslate2.get_supported_compute_types("cuda")))
            info["supported_cuda_types"] = cuda_types
            info["gpu_compatible"] = len(cuda_types) > 0
            # If RTX 5080 or float16 is supported, it is verified compatible
            info["gpu_verified"] = "float16" in cuda_types or "bfloat16" in cuda_types
    except Exception:
        info["gpu_compatible"] = False

    return info


def list_models():
    """Lists standard Faster-Whisper models and checks local cache across known model locations."""
    models_spec = [
        {"name": "tiny", "size_mb": 75, "vram_req_mb": 500, "speed": "10x", "description": "Ultra-fast preview, lowest resource footprint"},
        {"name": "base", "size_mb": 145, "vram_req_mb": 1000, "speed": "7x", "description": "Fast balanced model for quick drafts"},
        {"name": "small", "size_mb": 485, "vram_req_mb": 2000, "speed": "4x", "description": "Recommended daily driver for lecture transcripts"},
        {"name": "medium", "size_mb": 1500, "vram_req_mb": 4000, "speed": "2x", "description": "High accuracy for technical & accented speech"},
        {"name": "large-v3", "size_mb": 3100, "vram_req_mb": 8000, "speed": "1x", "description": "State-of-the-art maximum accuracy across 99+ languages"},
    ]

    candidate_model_dirs = [
        MODELS_DIR,
        LOCAL_MODELS_DIR,
        r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\models",
        os.path.join(SCRIPT_DIR, "models"),
    ]

    result = []
    for m in models_spec:
        cache_pattern = f"models--Systran--faster-whisper-{m['name']}"
        is_installed = False
        actual_size_bytes = 0

        for m_dir in candidate_model_dirs:
            if m_dir and os.path.isdir(m_dir):
                cache_path = os.path.join(m_dir, cache_pattern)
                if os.path.isdir(cache_path) and any(os.scandir(cache_path)):
                    is_installed = True
                    for root, _, files in os.walk(cache_path):
                        for f in files:
                            actual_size_bytes += os.path.getsize(os.path.join(root, f))
                    break

        result.append({
            "name": m["name"],
            "size_mb": m["size_mb"],
            "actual_size_mb": round(actual_size_bytes / (1024 * 1024), 1) if is_installed else 0,
            "vram_req_mb": m["vram_req_mb"],
            "speed": m["speed"],
            "description": m["description"],
            "is_installed": is_installed,
        })

    return result


def check_dependencies():
    """Returns detailed diagnostics of runtime libraries, CUDA DLLs, and Python environment."""
    dll_status = {}
    site_packages = os.path.join(sys.prefix, "Lib", "site-packages")
    if not os.path.isdir(site_packages):
        site_packages = os.path.join(SCRIPT_DIR, "venv", "Lib", "site-packages")

    if os.path.isdir(site_packages):
        for nvidia_sub in ["cublas", "cudnn", "cuda_nvrtc"]:
            dll_dir = os.path.join(site_packages, "nvidia", nvidia_sub, "bin")
            if os.path.isdir(dll_dir):
                dlls = [f for f in os.listdir(dll_dir) if f.endswith(".dll")]
                dll_status[nvidia_sub] = {
                    "path": dll_dir,
                    "dll_count": len(dlls),
                    "present": True,
                    "sample_dlls": dlls[:3]
                }
            else:
                dll_status[nvidia_sub] = {"present": False}

    cuda_count = 0
    try:
        cuda_count = ctranslate2.get_cuda_device_count()
    except Exception:
        pass

    return {
        "python_executable": sys.executable,
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "ctranslate2_version": ctranslate2.__version__,
        "pyav_version": av.__version__,
        "cuda_devices_detected": cuda_count,
        "cuda_compute_types": sorted(list(ctranslate2.get_supported_compute_types("cuda"))) if cuda_count > 0 else [],
        "cpu_compute_types": sorted(list(ctranslate2.get_supported_compute_types("cpu"))),
        "nvidia_dll_status": dll_status,
        "models_dir": MODELS_DIR,
        "temp_dir": TEMP_DIR,
    }


def download_model(model_name: str, req_id: str):
    """Downloads a Faster-Whisper model to local MODELS_DIR with explicit permission."""
    try:
        send_response({"type": "progress", "id": req_id, "stage": "DOWNLOADING", "progress_pct": 10, "message": f"Contacting repository for '{model_name}'..."})
        from faster_whisper.utils import download_model as hf_download
        downloaded_path = hf_download(model_name, output_dir=MODELS_DIR)
        send_response({"type": "response", "id": req_id, "success": True, "model_name": model_name, "path": downloaded_path})
    except Exception as e:
        send_response({"type": "error", "id": req_id, "error": f"Failed to download model {model_name}: {e}"})


def extract_audio(input_path: str, job_id: str) -> dict:
    """Uses PyAV (native FFmpeg) to probe media and extract 16kHz mono WAV."""
    if not os.path.exists(input_path):
        raise FileNotFoundError(f"Media file not found: {input_path}")

    container = av.open(input_path)
    audio_streams = [s for s in container.streams if s.type == "audio"]
    video_streams = [s for s in container.streams if s.type == "video"]

    if not audio_streams:
        container.close()
        raise ValueError("Selected media container contains no audio stream.")

    audio_stream = audio_streams[0]
    duration_sec = float(container.duration / av.time_base) if container.duration else 0.0

    metadata = {
        "filename": os.path.basename(input_path),
        "file_size_bytes": os.path.getsize(input_path),
        "duration_seconds": duration_sec,
        "container_format": container.format.name,
        "has_video": len(video_streams) > 0,
        "audio_codec": audio_stream.codec_context.name,
        "audio_channels": audio_stream.channels,
        "audio_sample_rate": audio_stream.rate,
    }

    # Extract clean 16kHz mono PCM WAV
    temp_wav = os.path.join(TEMP_DIR, f"edclipse_{job_id}.wav")
    resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)

    with wave.open(temp_wav, "wb") as wav_out:
        wav_out.setnchannels(1)
        wav_out.setsampwidth(2)
        wav_out.setframerate(16000)

        for frame in container.decode(audio_stream):
            global current_cancelled_job_id
            if current_cancelled_job_id == job_id:
                container.close()
                if os.path.exists(temp_wav):
                    os.remove(temp_wav)
                raise InterruptedError("Extraction cancelled by user.")

            resampled_frames = resampler.resample(frame)
            for r_frame in resampled_frames:
                wav_out.writeframes(r_frame.to_ndarray().tobytes())

    container.close()
    metadata["temp_wav_path"] = temp_wav
    return metadata


def transcribe_media(job_id: str, input_path: str, model_name: str, device: str, compute_type: str, language: str, cpu_threads: int, task: str = "transcribe"):
    """Executes full speech-to-text pipeline with progress reporting and cancellation."""
    global current_cancelled_job_id
    current_cancelled_job_id = None
    t_start = time.time()

    send_response({
        "type": "progress",
        "job_id": job_id,
        "stage": "EXTRACTING_AUDIO",
        "progress_pct": 5,
        "message": "Probing container and extracting 16kHz mono audio via FFmpeg...",
    })

    temp_wav_path = None
    try:
        # 1. Audio Extraction
        meta = extract_audio(input_path, job_id)
        temp_wav_path = meta["temp_wav_path"]
        duration_sec = meta["duration_seconds"]

        if current_cancelled_job_id == job_id:
            raise InterruptedError("Transcription cancelled.")

        send_response({
            "type": "progress",
            "job_id": job_id,
            "stage": "LOADING_MODEL",
            "progress_pct": 20,
            "message": f"Loading Faster-Whisper '{model_name}' on {device.upper()} ({compute_type})...",
            "metadata": meta,
        })

        # 2. Model Initialization with multi-directory resolution
        candidate_model_dirs = [
            MODELS_DIR,
            LOCAL_MODELS_DIR,
            r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\models",
            os.path.join(SCRIPT_DIR, "models"),
        ]
        resolved_download_root = MODELS_DIR
        for d in candidate_model_dirs:
            if d and os.path.isdir(os.path.join(d, f"models--Systran--faster-whisper-{model_name}")):
                resolved_download_root = d
                break

        num_workers = max(1, min(cpu_threads or 4, os.cpu_count() or 4))
        model = WhisperModel(
            model_name,
            device=device,
            compute_type=compute_type,
            cpu_threads=num_workers,
            download_root=resolved_download_root,
        )

        if current_cancelled_job_id == job_id:
            raise InterruptedError("Transcription cancelled.")

        send_response({
            "type": "progress",
            "job_id": job_id,
            "stage": "TRANSCRIBING",
            "progress_pct": 35,
            "message": "Running neural speech-to-text inference...",
        })

        # 3. Transcribe with generator
        lang_param = None if language == "auto" or not language else language
        task_param = task if task in ["transcribe", "translate"] else "transcribe"
        segments_gen, info = model.transcribe(
            temp_wav_path,
            language=lang_param,
            task=task_param,
            beam_size=5,
            vad_filter=True,
            vad_parameters=dict(min_silence_duration_ms=500),
        )

        segments = []
        cue_index = 1
        vtt_lines = ["WEBVTT", ""]
        srt_lines = []

        for seg in segments_gen:
            if current_cancelled_job_id == job_id:
                raise InterruptedError("Transcription cancelled.")

            clean_text = seg.text.strip()
            if not clean_text:
                continue

            seg_data = {
                "id": str(cue_index),
                "startTime": seg.start,
                "endTime": seg.end,
                "startTimeStr": format_timestamp_vtt(seg.start),
                "endTimeStr": format_timestamp_vtt(seg.end),
                "text": clean_text,
            }
            segments.append(seg_data)

            # WebVTT Cue
            vtt_lines.append(str(cue_index))
            vtt_lines.append(f"{format_timestamp_vtt(seg.start)} --> {format_timestamp_vtt(seg.end)}")
            vtt_lines.append(clean_text)
            vtt_lines.append("")

            # SRT Cue
            srt_lines.append(str(cue_index))
            srt_lines.append(f"{format_timestamp_srt(seg.start)} --> {format_timestamp_srt(seg.end)}")
            srt_lines.append(clean_text)
            srt_lines.append("")

            # Progress update based on audio duration
            if duration_sec > 0:
                pct = min(95, int(35 + (seg.end / duration_sec) * 55))
            else:
                pct = min(90, 35 + len(segments) * 2)

            send_response({
                "type": "progress",
                "job_id": job_id,
                "stage": "TRANSCRIBING",
                "progress_pct": pct,
                "elapsed_seconds": round(time.time() - t_start, 1),
                "latest_text": clean_text,
                "segments_count": len(segments),
            })

            cue_index += 1

        # 4. Final Packaging
        t_total = time.time() - t_start
        vtt_content = "\n".join(vtt_lines)
        srt_content = "\n".join(srt_lines)

        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "COMPLETED",
            "task": task_param,
            "elapsed_seconds": round(t_total, 2),
            "detected_language": info.language,
            "language_probability": round(info.language_probability, 3),
            "duration_seconds": round(duration_sec, 2),
            "segments_count": len(segments),
            "segments": segments,
            "vtt_content": vtt_content,
            "srt_content": srt_content,
        })

    except InterruptedError:
        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "CANCELLED",
            "message": "Transcription task was cancelled by user.",
        })
    except Exception as e:
        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "FAILED",
            "error": str(e),
            "error_type": type(e).__name__,
        })
    finally:
        # Explicitly release Faster-Whisper model and invoke garbage collection for GPU VRAM release
        if "model" in locals():
            try:
                del model
            except Exception:
                pass
        gc.collect()
        # Cleanup temporary audio files
        if temp_wav_path and os.path.exists(temp_wav_path):
            try:
                os.remove(temp_wav_path)
            except Exception:
                pass




def handle_translate_cues(job_id: str, cues: list, source_lang: str, target_lang: str, model_name: str = "default", device: str = "auto"):
    """Translates a batch of SubtitleCue dictionaries with progress updates and cancellation."""
    global current_cancelled_job_id
    current_cancelled_job_id = None
    t_start = time.time()

    send_response({
        "type": "progress",
        "job_id": job_id,
        "stage": "INITIALIZING_TRANSLATOR",
        "progress_pct": 5,
        "message": f"Initializing neural translation engine from '{source_lang}' to '{target_lang}'...",
    })

    try:
        def on_prog(p):
            send_response({
                "type": "progress",
                "job_id": job_id,
                "stage": p["stage"],
                "progress_pct": p["progress_pct"],
                "elapsed_seconds": round(time.time() - t_start, 1),
                "latest_translated_text": p["latest_translated_text"],
                "cues_translated": p["cues_translated"],
                "total_cues": p["total_cues"],
            })

        def is_cancelled():
            return current_cancelled_job_id == job_id

        translated_cues, vtt_content, srt_content = run_cue_translation(
            cues=cues,
            source_lang=source_lang,
            target_lang=target_lang,
            on_progress=on_prog,
            is_cancelled=is_cancelled,
        )

        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "COMPLETED",
            "source_language": source_lang,
            "target_language": target_lang,
            "elapsed_seconds": round(time.time() - t_start, 2),
            "segments_count": len(translated_cues),
            "segments": translated_cues,
            "vtt_content": vtt_content,
            "srt_content": srt_content,
        })
    except InterruptedError:
        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "CANCELLED",
            "message": "Translation task was cancelled by user.",
        })
    except Exception as e:
        send_response({
            "type": "result",
            "job_id": job_id,
            "status": "FAILED",
            "error": str(e),
            "error_type": type(e).__name__,
        })
    finally:
        gc.collect()

def main():
    """Main JSON-RPC command processing loop over stdin/stdout."""
    # Ensure stdout handles UTF-8 characters cleanly
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    send_response({"type": "ready", "version": "1.0.0", "pid": os.getpid()})

    for line in sys.stdin:
        if not line.strip():
            continue

        try:
            req = json.loads(line)
        except Exception as e:
            send_response({"type": "error", "error": f"Invalid JSON payload: {e}"})
            continue

        cmd = req.get("command")
        req_id = req.get("id")

        if cmd == "probe_hardware":
            hw = probe_hardware()
            send_response({"type": "response", "id": req_id, "data": hw})

        elif cmd == "check_dependencies":
            deps = check_dependencies()
            send_response({"type": "response", "id": req_id, "data": deps})

        elif cmd == "download_model":
            target_model = req.get("model", "base")
            download_model(target_model, req_id)

        elif cmd == "list_models":
            models = list_models()
            send_response({"type": "response", "id": req_id, "data": models})

        elif cmd == "transcribe":
            job_id = req.get("job_id", str(uuid.uuid4()))
            input_path = req.get("input_path")
            model_name = req.get("model", "tiny")
            device = req.get("device", "auto")
            compute_type = req.get("compute_type", "default")
            language = req.get("language", "auto")
            cpu_threads = req.get("cpu_threads", 4)

            # Auto device resolution
            if device == "auto":
                try:
                    if ctranslate2.get_cuda_device_count() > 0:
                        device = "cuda"
                        compute_type = "float16" if compute_type == "default" else compute_type
                    else:
                        device = "cpu"
                        compute_type = "int8" if compute_type == "default" else compute_type
                except Exception:
                    device = "cpu"
                    compute_type = "int8" if compute_type == "default" else compute_type
            elif compute_type == "default":
                compute_type = "float16" if device == "cuda" else "int8"

            task = req.get("task", "transcribe")
            t = threading.Thread(
                target=transcribe_media,
                kwargs={
                    "job_id": job_id,
                    "input_path": input_path,
                    "model_name": model_name,
                    "device": device,
                    "compute_type": compute_type,
                    "language": language,
                    "cpu_threads": cpu_threads,
                    "task": task,
                },
                daemon=True,
            )
            t.start()

        elif cmd == "translate_cues":
            job_id = req.get("job_id", str(uuid.uuid4()))
            cues = req.get("cues", [])
            source_lang = req.get("source_language", "en")
            target_lang = req.get("target_language", "ur")
            model_name = req.get("model", "default")
            device = req.get("device", "auto")

            t = threading.Thread(
                target=handle_translate_cues,
                kwargs={
                    "job_id": job_id,
                    "cues": cues,
                    "source_lang": source_lang,
                    "target_lang": target_lang,
                    "model_name": model_name,
                    "device": device,
                },
                daemon=True,
            )
            t.start()

        elif cmd == "cancel":
            target_job_id = req.get("job_id")
            global current_cancelled_job_id
            current_cancelled_job_id = target_job_id
            send_response({"type": "response", "id": req_id, "cancelled_job_id": target_job_id})

        elif cmd == "ping":
            send_response({"type": "response", "id": req_id, "pong": True})

        else:
            send_response({"type": "error", "id": req_id, "error": f"Unknown command: {cmd}"})


if __name__ == "__main__":
    main()
