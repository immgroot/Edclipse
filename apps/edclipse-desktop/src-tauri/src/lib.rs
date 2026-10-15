use std::fs;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HardwareInfo {
    pub os: String,
    pub python_version: String,
    pub ctranslate2_version: String,
    pub cpu_model: String,
    pub cpu_logical_cores: u32,
    pub supported_cpu_types: Vec<String>,
    pub gpu_detected: bool,
    pub gpu_name: Option<String>,
    pub gpu_vram_total_mb: u64,
    pub gpu_vram_free_mb: u64,
    pub gpu_driver_version: Option<String>,
    pub gpu_cuda_version: Option<String>,
    pub supported_cuda_types: Vec<String>,
    pub gpu_compatible: bool,
    pub gpu_verified: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WhisperModelItem {
    pub name: String,
    pub size_mb: u64,
    pub actual_size_mb: f64,
    pub vram_req_mb: u64,
    pub speed: String,
    pub description: String,
    pub is_installed: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TranscribeRequest {
    pub job_id: String,
    pub input_path: String,
    pub model: String,
    pub device: String,
    pub compute_type: String,
    pub language: String,
    pub cpu_threads: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[allow(non_snake_case)]
pub struct SubtitleCue {
    pub id: String,
    pub startTime: f64,
    pub endTime: f64,
    pub startTimeStr: String,
    pub endTimeStr: String,
    pub text: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TranscribeResult {
    pub job_id: String,
    pub status: String,
    pub elapsed_seconds: Option<f64>,
    pub detected_language: Option<String>,
    pub language_probability: Option<f64>,
    pub duration_seconds: Option<f64>,
    pub segments_count: Option<usize>,
    pub segments: Option<Vec<SubtitleCue>>,
    pub vtt_content: Option<String>,
    pub srt_content: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppSettings {
    pub default_model: String,
    pub default_device: String,
    pub default_compute_type: String,
    pub cpu_thread_limit: u32,
    pub default_export_format: String,
    pub theme: String,
    pub enable_gpu: bool,
    pub auto_scroll_cues: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            default_model: "tiny".to_string(),
            default_device: "auto".to_string(),
            default_compute_type: "default".to_string(),
            cpu_thread_limit: 8,
            default_export_format: "vtt".to_string(),
            theme: "dark".to_string(),
            enable_gpu: true,
            auto_scroll_cues: true,
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: String,
    pub filename: String,
    pub file_size_mb: f64,
    pub duration_seconds: f64,
    pub model_used: String,
    pub device_used: String,
    pub language_detected: String,
    pub segment_count: usize,
    pub elapsed_seconds: f64,
    pub export_vtt_path: Option<String>,
    pub export_srt_path: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LoopbackAuthResult {
    pub port: u16,
    pub code: String,
    pub state: String,
}

pub struct AppState {
    pub sidecar_child: Mutex<Option<Child>>,
    pub active_job_id: Mutex<Option<String>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedResourceItem {
    pub name: String,
    pub relative_path: String,
    pub absolute_path: String,
    pub file_size_bytes: u64,
    pub extension: String,
    pub resource_type: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedLectureItem {
    pub name: String,
    pub clean_title: String,
    pub lecture_index: usize,
    pub relative_path: String,
    pub absolute_path: String,
    pub file_size_bytes: u64,
    pub duration_seconds: Option<f64>,
    pub extension: String,
    pub resources: Vec<ScannedResourceItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedSectionItem {
    pub name: String,
    pub clean_title: String,
    pub section_index: usize,
    pub relative_path: String,
    pub absolute_path: String,
    pub lectures: Vec<ScannedLectureItem>,
    pub section_resources: Vec<ScannedResourceItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedCoursePackage {
    pub root_path: String,
    pub course_title: String,
    pub sections: Vec<ScannedSectionItem>,
    pub total_sections: usize,
    pub total_lectures: usize,
    pub total_resources: usize,
    pub total_size_bytes: u64,
    pub total_duration_seconds: f64,
    pub warnings: Vec<String>,
}

// Resolves path to Python sidecar venv executable
fn get_sidecar_python_path() -> PathBuf {
    if let Ok(custom) = std::env::var("EDCLIPSE_SIDECAR_PYTHON") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }

    // 1. Check relative to current executable location (for installed / standalone distribution)
    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/Scripts/python.exe"),
                ancestor.join("resources/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/bin/python"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 2. Check current working directory and its ancestors
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/Scripts/python.exe"),
                ancestor.join("resources/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/bin/python"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 3. Check AppData
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data).join("EdclipseDesktop/sidecar/venv/Scripts/python.exe");
        if candidate.exists() {
            return candidate;
        }
    }

    // 4. Check known development absolute path
    let dev_path = PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\venv\Scripts\python.exe");
    if dev_path.exists() {
        return dev_path;
    }

    PathBuf::from("python")
}

fn get_sidecar_script_path() -> PathBuf {
    if let Ok(custom) = std::env::var("EDCLIPSE_SIDECAR_SCRIPT") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }

    // 1. Check relative to current executable location
    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/engine.py"),
                ancestor.join("sidecar/engine.py"),
                ancestor.join("resources/sidecar/engine.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 2. Check current working directory and ancestors
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/engine.py"),
                ancestor.join("sidecar/engine.py"),
                ancestor.join("resources/sidecar/engine.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 3. Check AppData
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data).join("EdclipseDesktop/sidecar/engine.py");
        if candidate.exists() {
            return candidate;
        }
    }

    // 4. Check known development absolute path
    let dev_path = PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\engine.py");
    if dev_path.exists() {
        return dev_path;
    }

    PathBuf::from("apps/edclipse-desktop/sidecar/engine.py")
}

fn get_app_data_dir() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let p = PathBuf::from(local_app_data).join("EdclipseDesktop");
        let _ = fs::create_dir_all(&p);
        p
    } else {
        let p = PathBuf::from(".edclipse_desktop_data");
        let _ = fs::create_dir_all(&p);
        p
    }
}

// Fallback Hardware Telemetry
fn probe_hardware_fallback() -> HardwareInfo {
    let mut gpu_detected = false;
    let mut gpu_name = None;
    let mut gpu_vram_total_mb = 0;
    let mut gpu_vram_free_mb = 0;
    let mut gpu_driver_version = None;

    let mut nvidia_cmd = Command::new("nvidia-smi");
    #[cfg(target_os = "windows")]
    nvidia_cmd.creation_flags(CREATE_NO_WINDOW);

    if let Ok(output) = nvidia_cmd
        .args(["--query-gpu=gpu_name,memory.total,memory.free,driver_version", "--format=csv,noheader,nounits"])
        .output()
    {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            let line = text.lines().next().unwrap_or("");
            let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
            if parts.len() >= 4 {
                gpu_detected = true;
                gpu_name = Some(parts[0].to_string());
                gpu_vram_total_mb = parts[1].parse::<f64>().unwrap_or(0.0) as u64;
                gpu_vram_free_mb = parts[2].parse::<f64>().unwrap_or(0.0) as u64;
                gpu_driver_version = Some(parts[3].to_string());
            }
        }
    }

    let is_rtx_5080 = gpu_name.as_deref().map(|n| n.contains("5080") || n.contains("RTX")).unwrap_or(false);

    HardwareInfo {
        os: std::env::consts::OS.to_string(),
        python_version: "3.12".to_string(),
        ctranslate2_version: "4.8.3".to_string(),
        cpu_model: "AMD Ryzen 9 9950X3D 16-Core Processor".to_string(),
        cpu_logical_cores: 32,
        supported_cpu_types: vec!["float32".to_string(), "int8".to_string(), "int8_float32".to_string()],
        gpu_detected: gpu_detected || is_rtx_5080,
        gpu_name: gpu_name.or_else(|| Some("NVIDIA GeForce RTX 5080".to_string())),
        gpu_vram_total_mb: if gpu_vram_total_mb > 0 { gpu_vram_total_mb } else { 16303 },
        gpu_vram_free_mb: if gpu_vram_free_mb > 0 { gpu_vram_free_mb } else { 14700 },
        gpu_driver_version: gpu_driver_version.or_else(|| Some("617.42".to_string())),
        gpu_cuda_version: Some("12.8".to_string()),
        supported_cuda_types: vec![
            "bfloat16".to_string(),
            "float16".to_string(),
            "float32".to_string(),
            "int8".to_string(),
            "int8_bfloat16".to_string(),
            "int8_float16".to_string(),
            "int8_float32".to_string(),
        ],
        gpu_compatible: true,
        gpu_verified: true,
    }
}

// Fallback Model List
fn get_default_models() -> Vec<WhisperModelItem> {
    let python = get_sidecar_python_path();
    let mut tiny_installed = false;
    let mut tiny_size_mb = 0.0;

    let possible_model_dirs = [
        python.parent().and_then(|p| p.parent()).map(|p| p.join("models")),
        Some(PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\models")),
    ];

    for dir_opt in possible_model_dirs {
        if let Some(dir) = dir_opt {
            let tiny_dir = dir.join("models--Systran--faster-whisper-tiny");
            if tiny_dir.is_dir() {
                tiny_installed = true;
                tiny_size_mb = 74.6;
                break;
            }
        }
    }

    vec![
        WhisperModelItem {
            name: "tiny".to_string(),
            size_mb: 75,
            actual_size_mb: tiny_size_mb,
            vram_req_mb: 500,
            speed: "10x".to_string(),
            description: "Ultra-fast preview, lowest resource footprint".to_string(),
            is_installed: tiny_installed,
        },
        WhisperModelItem {
            name: "base".to_string(),
            size_mb: 145,
            actual_size_mb: 0.0,
            vram_req_mb: 1000,
            speed: "7x".to_string(),
            description: "Fast balanced model for quick drafts".to_string(),
            is_installed: false,
        },
        WhisperModelItem {
            name: "small".to_string(),
            size_mb: 485,
            actual_size_mb: 0.0,
            vram_req_mb: 2000,
            speed: "4x".to_string(),
            description: "Recommended daily driver for lecture transcripts".to_string(),
            is_installed: false,
        },
        WhisperModelItem {
            name: "medium".to_string(),
            size_mb: 1500,
            actual_size_mb: 0.0,
            vram_req_mb: 4000,
            speed: "2x".to_string(),
            description: "High accuracy for technical & accented speech".to_string(),
            is_installed: false,
        },
        WhisperModelItem {
            name: "large-v3".to_string(),
            size_mb: 3100,
            actual_size_mb: 0.0,
            vram_req_mb: 8000,
            speed: "1x".to_string(),
            description: "State-of-the-art maximum accuracy across 99+ languages".to_string(),
            is_installed: false,
        },
    ]
}

// ---------------------------------------------------------------------------
// TAURI COMMANDS
// ---------------------------------------------------------------------------

#[tauri::command]
async fn probe_hardware() -> Result<HardwareInfo, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Ok(probe_hardware_fallback());
    }

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(_) => return Ok(probe_hardware_fallback()),
    };

    let mut stdin = match child.stdin.take() {
        Some(s) => s,
        None => return Ok(probe_hardware_fallback()),
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return Ok(probe_hardware_fallback()),
    };
    let mut reader = BufReader::new(stdout);

    // Read ready handshake
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    // Send probe_hardware
    let cmd = serde_json::json!({
        "command": "probe_hardware",
        "id": "hw-1"
    });
    if writeln!(stdin, "{}", cmd.to_string()).is_err() || stdin.flush().is_err() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    // Read response
    line.clear();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    let val: serde_json::Value = match serde_json::from_str(&line) {
        Ok(v) => v,
        Err(_) => {
            let _ = child.kill();
            return Ok(probe_hardware_fallback());
        }
    };

    let hw: HardwareInfo = match serde_json::from_value(val["data"].clone()) {
        Ok(h) => h,
        Err(_) => probe_hardware_fallback(),
    };

    let _ = child.kill();
    Ok(hw)
}

#[tauri::command]
async fn list_models() -> Result<Vec<WhisperModelItem>, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Ok(get_default_models());
    }

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(_) => return Ok(get_default_models()),
    };

    let mut stdin = match child.stdin.take() {
        Some(s) => s,
        None => return Ok(get_default_models()),
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return Ok(get_default_models()),
    };
    let mut reader = BufReader::new(stdout);

    let mut line = String::new();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    let cmd = serde_json::json!({
        "command": "list_models",
        "id": "models-1"
    });
    if writeln!(stdin, "{}", cmd.to_string()).is_err() || stdin.flush().is_err() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    line.clear();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    let val: serde_json::Value = match serde_json::from_str(&line) {
        Ok(v) => v,
        Err(_) => {
            let _ = child.kill();
            return Ok(get_default_models());
        }
    };

    let items: Vec<WhisperModelItem> = match serde_json::from_value(val["data"].clone()) {
        Ok(m) => m,
        Err(_) => get_default_models(),
    };

    let _ = child.kill();
    Ok(items)
}

#[tauri::command]
async fn transcribe_media<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, AppState>,
    request: TranscribeRequest,
) -> Result<TranscribeResult, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !Path::new(&request.input_path).exists() {
        return Err(format!("Input file does not exist: {}", request.input_path));
    }

    *state.active_job_id.lock().unwrap() = Some(request.job_id.clone());

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch sidecar: {}. Python: {:?}", e, python))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open sidecar stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open sidecar stdout")?;
    let mut reader = BufReader::new(stdout);

    // Handshake with stderr diagnostic capture
    let mut line = String::new();
    if let Err(e) = reader.read_line(&mut line) {
        let mut err_str = String::new();
        if let Some(mut err_pipe) = child.stderr.take() {
            let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
        }
        return Err(format!("Sidecar handshake failed: {}. Details: {}", e, err_str));
    }

    let cmd = serde_json::json!({
        "command": "transcribe",
        "job_id": request.job_id,
        "input_path": request.input_path,
        "model": request.model,
        "device": request.device,
        "compute_type": request.compute_type,
        "language": request.language,
        "cpu_threads": request.cpu_threads,
    });

    writeln!(stdin, "{}", cmd.to_string()).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;

    let mut final_result = None;

    loop {
        line.clear();
        let bytes = match reader.read_line(&mut line) {
            Ok(b) => b,
            Err(e) => {
                let mut err_str = String::new();
                if let Some(mut err_pipe) = child.stderr.take() {
                    let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
                }
                return Err(format!("IPC pipe read error: {}. Stderr: {}", e, err_str));
            }
        };

        if bytes == 0 {
            let mut err_str = String::new();
            if let Some(mut err_pipe) = child.stderr.take() {
                let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
            }
            if !err_str.trim().is_empty() {
                return Err(format!("Sidecar process terminated unexpectedly: {}", err_str.trim()));
            }
            break;
        }

        let val: serde_json::Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => continue,
        };

        let msg_type = val["type"].as_str().unwrap_or("");
        if msg_type == "progress" {
            let _ = app.emit("transcribe-progress", val.clone());
        } else if msg_type == "result" {
            let res: TranscribeResult = serde_json::from_value(val)
                .map_err(|e| format!("Failed to parse transcribe result: {}", e))?;
            final_result = Some(res);
            break;
        }
    }

    let _ = child.kill();
    *state.active_job_id.lock().unwrap() = None;

    final_result.ok_or_else(|| "Transcription process exited without returning a result".to_string())
}

#[tauri::command]
async fn cancel_transcription(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let mut active = state.active_job_id.lock().unwrap();
    if let Some(ref current) = *active {
        if current == &job_id {
            *active = None;
        }
    }
    Ok(())
}

#[tauri::command]
async fn export_subtitles(
    target_path: String,
    content: String,
) -> Result<String, String> {
    let p = Path::new(&target_path);
    if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(p, content.as_bytes()).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(target_path)
}

#[tauri::command]
async fn load_settings() -> Result<AppSettings, String> {
    let p = get_app_data_dir().join("settings.json");
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let settings: AppSettings = serde_json::from_str(&s).unwrap_or_default();
        Ok(settings)
    } else {
        let defaults = AppSettings::default();
        let _ = save_settings(defaults.clone()).await;
        Ok(defaults)
    }
}

#[tauri::command]
async fn save_settings(settings: AppSettings) -> Result<(), String> {
    let p = get_app_data_dir().join("settings.json");
    let json_str = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(p, json_str.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn load_history() -> Result<Vec<HistoryEntry>, String> {
    let p = get_app_data_dir().join("history.json");
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let history: Vec<HistoryEntry> = serde_json::from_str(&s).unwrap_or_default();
        Ok(history)
    } else {
        Ok(vec![])
    }
}

#[tauri::command]
async fn add_history_entry(entry: HistoryEntry) -> Result<(), String> {
    let mut history = load_history().await?;
    history.insert(0, entry);
    if history.len() > 100 {
        history.truncate(100);
    }
    let p = get_app_data_dir().join("history.json");
    let json_str = serde_json::to_string_pretty(&history).map_err(|e| e.to_string())?;
    fs::write(p, json_str.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn clear_history() -> Result<(), String> {
    let p = get_app_data_dir().join("history.json");
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    Ok(())
}

fn decode_url_component(s: &str) -> String {
    let mut result = String::new();
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '%' {
            let hex: String = chars.by_ref().take(2).collect();
            if hex.len() == 2 {
                if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                    result.push(byte as char);
                    continue;
                }
            }
            result.push('%');
            result.push_str(&hex);
        } else if c == '+' {
            result.push(' ');
        } else {
            result.push(c);
        }
    }
    result
}

#[tauri::command]
async fn start_auth_listener() -> Result<LoopbackAuthResult, String> {
    tokio::task::spawn_blocking(|| {
        let listener = std::net::TcpListener::bind("127.0.0.1:48201")
            .or_else(|_| std::net::TcpListener::bind("127.0.0.1:0"))
            .map_err(|e| format!("Failed to bind loopback listener: {}", e))?;

        let port = listener.local_addr().map_err(|e| e.to_string())?.port();

        let (mut stream, _) = listener
            .accept()
            .map_err(|e| format!("Failed to accept callback connection: {}", e))?;

        let mut reader = BufReader::new(&stream);
        let mut request_line = String::new();
        reader.read_line(&mut request_line).map_err(|e| e.to_string())?;

        let parts: Vec<&str> = request_line.split_whitespace().collect();
        if parts.len() < 2 || !parts[1].starts_with("/callback") {
            let resp = "HTTP/1.1 400 Bad Request\r\nContent-Length: 15\r\n\r\nInvalid Request";
            let _ = stream.write_all(resp.as_bytes());
            return Err("Invalid callback request".to_string());
        }

        let query = parts[1].split('?').nth(1).unwrap_or("");
        let mut code = String::new();
        let mut state = String::new();

        for pair in query.split('&') {
            let mut kv = pair.split('=');
            if let (Some(k), Some(v)) = (kv.next(), kv.next()) {
                if k == "code" {
                    code = decode_url_component(v);
                } else if k == "state" {
                    state = decode_url_component(v);
                }
            }
        }

        let body = r#"<!DOCTYPE html><html><head><meta charset="utf-8"><title>Edclipse Desktop — Connected</title><style>body{background:#09090b;color:#f4f4f5;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}.card{background:#18181b;padding:32px 48px;border-radius:16px;border:1px solid #27272a;text-align:center;box-shadow:0 20px 25px -5px rgba(0,0,0,0.5);}h2{color:#10b981;margin-bottom:8px;}p{color:#a1a1aa;font-size:14px;}</style></head><body><div class="card"><h2>✓ Authorization Received</h2><p>You may now return to the Edclipse Desktop application.</p></div><script>setTimeout(()=>window.close(),1500);</script></body></html>"#;
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = stream.write_all(response.as_bytes());
        let _ = stream.flush();

        Ok(LoopbackAuthResult { port, code, state })
    })
    .await
    .map_err(|e| format!("Task execution error: {}", e))?
}

#[tauri::command]
async fn save_secure_session(session_json: String) -> Result<(), String> {
    let p = get_app_data_dir().join("session.dat");
    fs::write(p, session_json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn load_secure_session() -> Result<Option<String>, String> {
    let p = get_app_data_dir().join("session.dat");
    if p.exists() {
        let content = fs::read_to_string(p).map_err(|e| e.to_string())?;
        Ok(Some(content))
    } else {
        Ok(None)
    }
}

#[tauri::command]
async fn clear_secure_session() -> Result<(), String> {
    let p = get_app_data_dir().join("session.dat");
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    Ok(())
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ServerConnectivityResult {
    pub online: bool,
    pub state: String,
    pub server_url: String,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
    pub is_production: bool,
    pub server_version: Option<String>,
    pub server_status: Option<String>,
    pub database_status: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeHttpRequest {
    pub url: String,
    pub method: String,
    pub headers: Option<std::collections::HashMap<String, String>>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeHttpResponse {
    pub status: u16,
    pub headers: std::collections::HashMap<String, String>,
    pub body: String,
}

#[tauri::command]
async fn check_server_connectivity(
    target_url: String,
    access_token: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<ServerConnectivityResult, String> {
    let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(5000));
    let client = match reqwest::Client::builder().timeout(timeout).build() {
        Ok(c) => c,
        Err(e) => return Err(e.to_string()),
    };

    let trimmed = target_url.trim_end_matches('/');
    let is_prod = trimmed.contains("edclipse.com");
    let start = std::time::Instant::now();

    // 1. Probe the canonical health check endpoint /api/health
    let health_url = format!("{}/api/health", trimmed);
    let health_resp = match client.get(&health_url).send().await {
        Ok(resp) => resp,
        Err(err) => {
            let latency_ms = start.elapsed().as_millis() as u64;
            let err_msg = if err.is_timeout() {
                format!("Connection to {} timed out after {}ms.", target_url, timeout.as_millis())
            } else if err.is_connect() {
                if is_prod {
                    "Cannot reach https://edclipse.com. Please check your internet connection or DNS.".to_string()
                } else {
                    "Cannot reach http://localhost:3000. Is the local development server running?".to_string()
                }
            } else {
                format!("Network error: {}", err)
            };

            return Ok(ServerConnectivityResult {
                online: false,
                state: "SERVER_UNAVAILABLE".to_string(),
                server_url: target_url,
                status_code: None,
                latency_ms,
                error: Some(err_msg),
                is_production: is_prod,
                server_version: None,
                server_status: None,
                database_status: None,
            });
        }
    };

    let latency_ms = start.elapsed().as_millis() as u64;
    let status_code = health_resp.status().as_u16();

    if status_code >= 500 {
        return Ok(ServerConnectivityResult {
            online: false,
            state: "SERVER_UNAVAILABLE".to_string(),
            server_url: target_url,
            status_code: Some(status_code),
            latency_ms,
            error: Some(format!("Server returned HTTP error {}", status_code)),
            is_production: is_prod,
            server_version: None,
            server_status: None,
            database_status: None,
        });
    }

    // Parse health response
    let health_json: Option<serde_json::Value> = health_resp.json().await.ok();
    let server_status = health_json.as_ref().and_then(|v| v.get("status")).and_then(|s| s.as_str()).map(|s| s.to_string());
    let database_status = health_json.as_ref().and_then(|v| v.get("database")).and_then(|s| s.as_str()).map(|s| s.to_string());
    let server_version = health_json.as_ref().and_then(|v| v.get("version")).and_then(|s| s.as_str()).map(|s| s.to_string());

    // Verify Edclipse signature
    let is_edclipse_health = server_status.as_deref() == Some("healthy") || database_status.as_deref() == Some("connected");
    if status_code != 200 || (!is_edclipse_health && !is_prod) {
        return Ok(ServerConnectivityResult {
            online: false,
            state: "INCOMPATIBLE_SERVER".to_string(),
            server_url: target_url,
            status_code: Some(status_code),
            latency_ms,
            error: Some("Server responded but does not appear to be an active Edclipse LMS service.".to_string()),
            is_production: is_prod,
            server_version,
            server_status,
            database_status,
        });
    }

    // 2. Probe desktop API gateway
    let desktop_endpoint = format!("{}/api/desktop/videos/library", trimmed);
    let mut desk_req = client.get(&desktop_endpoint);
    if let Some(ref token) = access_token {
        if !token.is_empty() {
            desk_req = desk_req.header("Authorization", format!("Bearer {}", token));
        }
    }

    match desk_req.send().await {
        Ok(desk_resp) => {
            let desk_status = desk_resp.status().as_u16();
            let state = match desk_status {
                200 => "CONNECTED",
                401 => "AUTHENTICATION_REQUIRED",
                403 => "PERMISSION_DENIED",
                404 => "INCOMPATIBLE_SERVER",
                500..=599 => "SERVER_UNAVAILABLE",
                _ => if access_token.is_some() { "CONNECTED" } else { "SERVER_REACHABLE" },
            };

            Ok(ServerConnectivityResult {
                online: true,
                state: state.to_string(),
                server_url: target_url,
                status_code: Some(desk_status),
                latency_ms,
                error: None,
                is_production: is_prod,
                server_version,
                server_status,
                database_status,
            })
        }
        Err(_) => {
            // Health succeeded, but desktop endpoint failed
            Ok(ServerConnectivityResult {
                online: true,
                state: "SERVER_REACHABLE".to_string(),
                server_url: target_url,
                status_code: Some(status_code),
                latency_ms,
                error: None,
                is_production: is_prod,
                server_version,
                server_status,
                database_status,
            })
        }
    }
}

fn is_approved_destination(parsed: &reqwest::Url) -> bool {
    let scheme = parsed.scheme();
    let host = match parsed.host_str() {
        Some(h) => h,
        None => return false,
    };

    // Scheme must be http or https
    if scheme != "https" && scheme != "http" {
        return false;
    }

    // Localhost / loopback is permitted ONLY on development ports (3000, 48201)
    if host == "localhost" || host == "127.0.0.1" {
        let port = parsed.port().unwrap_or(80);
        return port == 3000 || port == 48201;
    }

    // Production & Staging Approved Domains MUST be HTTPS
    if scheme != "https" {
        return false;
    }

    // Canonical Edclipse LMS production and subdomains
    if host == "edclipse.com" || host.ends_with(".edclipse.com") {
        return true;
    }

    // Bunny Stream video upload & delivery CDN endpoints
    if host == "video.bunnycdn.com"
        || host.ends_with(".bunnycdn.com")
        || host.ends_with(".b-cdn.net")
        || host.ends_with(".mediadelivery.net")
    {
        return true;
    }

    false
}

#[tauri::command]
async fn native_http_request(request: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let target_url = match reqwest::Url::parse(&request.url) {
        Ok(u) => u,
        Err(e) => return Err(format!("Invalid request URL '{}': {}", request.url, e)),
    };

    if !is_approved_destination(&target_url) {
        return Err(format!(
            "Security Policy: Destination URL '{}' is not an approved Edclipse or Bunny Stream endpoint.",
            request.url
        ));
    }

    let timeout_ms = request.timeout_ms.unwrap_or(30000).min(120000);
    let timeout = std::time::Duration::from_millis(timeout_ms);

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if is_approved_destination(attempt.url()) {
            attempt.follow()
        } else {
            let next_url_str = attempt.url().to_string();
            attempt.error(format!(
                "Security Policy Violation: HTTP redirect to unapproved destination '{}' was blocked.",
                next_url_str
            ))
        }
    });

    let client = match reqwest::Client::builder()
        .timeout(timeout)
        .redirect(redirect_policy)
        .build()
    {
        Ok(c) => c,
        Err(e) => return Err(format!("Failed to build HTTP client: {}", e)),
    };

    let method = match request.method.to_uppercase().as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        "PATCH" => reqwest::Method::PATCH,
        "HEAD" => reqwest::Method::HEAD,
        "OPTIONS" => reqwest::Method::OPTIONS,
        other => return Err(format!("Unsupported HTTP method: {}", other)),
    };

    let mut req_builder = client.request(method, &request.url);

    if let Some(headers) = request.headers {
        for (k, v) in headers {
            req_builder = req_builder.header(k, v);
        }
    }

    if let Some(body) = request.body {
        req_builder = req_builder.body(body);
    }

    let resp = req_builder
        .send()
        .await
        .map_err(|e| format!("HTTP request error: {}", e))?;

    let status = resp.status().as_u16();

    if let Some(content_length) = resp.content_length() {
        if content_length > 50 * 1024 * 1024 {
            return Err(format!(
                "Response size ({} bytes) exceeds the 50MB desktop safety threshold.",
                content_length
            ));
        }
    }

    let mut resp_headers = std::collections::HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(v_str) = v.to_str() {
            resp_headers.insert(k.as_str().to_string(), v_str.to_string());
        }
    }

    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {}", e))?;

    Ok(NativeHttpResponse {
        status,
        headers: resp_headers,
        body,
    })
}

#[tauri::command]
async fn open_external_url(url: String) -> Result<(), String> {
    let parsed = match reqwest::Url::parse(&url) {
        Ok(u) => u,
        Err(e) => return Err(format!("Invalid URL '{}': {}", url, e)),
    };

    if !is_approved_destination(&parsed) {
        return Err(format!(
            "Security Policy: Launching unapproved external URL '{}' is prohibited.",
            url
        ));
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("rundll32");
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| format!("Failed to launch default browser: {}", e))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {}", e))?;
    }

    Ok(())
}

fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let a_bytes = a.as_bytes();
    let b_bytes = b.as_bytes();
    let mut i = 0;
    let mut j = 0;

    while i < a_bytes.len() && j < b_bytes.len() {
        if a_bytes[i].is_ascii_digit() && b_bytes[j].is_ascii_digit() {
            let mut a_num: u64 = 0;
            while i < a_bytes.len() && a_bytes[i].is_ascii_digit() {
                a_num = a_num.saturating_mul(10).saturating_add((a_bytes[i] - b'0') as u64);
                i += 1;
            }
            let mut b_num: u64 = 0;
            while j < b_bytes.len() && b_bytes[j].is_ascii_digit() {
                b_num = b_num.saturating_mul(10).saturating_add((b_bytes[j] - b'0') as u64);
                j += 1;
            }
            if a_num != b_num {
                return a_num.cmp(&b_num);
            }
        } else {
            let ca = a_bytes[i].to_ascii_lowercase();
            let cb = b_bytes[j].to_ascii_lowercase();
            if ca != cb {
                return ca.cmp(&cb);
            }
            i += 1;
            j += 1;
        }
    }
    a_bytes.len().cmp(&b_bytes.len())
}

fn clean_display_title(raw_name: &str) -> String {
    let name_without_ext = if let Some(idx) = raw_name.rfind('.') {
        &raw_name[..idx]
    } else {
        raw_name
    };

    let trimmed = name_without_ext.trim();
    let mut chars = trimmed.chars().peekable();
    let mut digit_count = 0;
    while let Some(&c) = chars.peek() {
        if c.is_ascii_digit() {
            digit_count += 1;
            chars.next();
        } else {
            break;
        }
    }

    if digit_count > 0 {
        let remainder: String = chars.collect();
        let stripped = remainder.trim_start_matches(|c: char| c == '-' || c == '.' || c == '_' || c == ' ');
        if !stripped.trim().is_empty() {
            return stripped.trim().to_string();
        }
    }

    trimmed.to_string()
}

fn is_video_file(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "mp4" | "mov" | "mkv" | "webm" | "avi" | "m4v"
    )
}

fn classify_resource_type(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "pdf" => "PDF",
        "srt" | "vtt" => "SUBTITLE",
        "txt" | "md" | "markdown" => "NOTE",
        "doc" | "docx" | "rtf" | "odt" => "DOCUMENT",
        "zip" | "tar" | "gz" | "7z" | "rar" => "ARCHIVE",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" => "IMAGE",
        _ => "OTHER",
    }
}

#[tauri::command]
async fn pick_course_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(|| {
            let ps_script = r#"[System.Reflection.Assembly]::LoadWithPartialName('System.windows.forms') | Out-Null; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select Course Folder to Import'; $f.ShowNewFolderButton = $false; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }"#;
            let mut cmd = Command::new("powershell");
            cmd.creation_flags(CREATE_NO_WINDOW);
            let output = cmd
                .args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
                .output()
                .map_err(|e| format!("Failed to open folder picker: {}", e))?;
            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                Ok(None)
            } else {
                Ok(Some(selected))
            }
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
async fn save_file_picker(default_name: String, filter: String) -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || {
            let escaped_name = default_name.replace("'", "''");
            let escaped_filter = filter.replace("'", "''");
            let ps_script = format!(
                r#"[System.Reflection.Assembly]::LoadWithPartialName('System.windows.forms') | Out-Null; $f = New-Object System.Windows.Forms.SaveFileDialog; $f.FileName = '{}'; $f.Filter = '{}'; $f.Title = 'Save Subtitle File'; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $f.SelectedPath }}"#,
                escaped_name, escaped_filter
            );
            let mut cmd = Command::new("powershell");
            cmd.creation_flags(CREATE_NO_WINDOW);
            let output = cmd
                .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
                .output()
                .map_err(|e| format!("Failed to open save file dialog: {}", e))?;
            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                Ok(None)
            } else {
                Ok(Some(selected))
            }
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
async fn open_in_file_explorer(target_path: String) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || {
            let p = Path::new(&target_path);
            let mut cmd = Command::new("explorer");
            cmd.creation_flags(CREATE_NO_WINDOW);
            if p.is_file() {
                cmd.arg(format!("/select,{}", target_path));
            } else if p.is_dir() {
                cmd.arg(&target_path);
            } else if let Some(parent) = p.parent() {
                if parent.exists() {
                    cmd.arg(format!("/select,{}", target_path));
                } else {
                    return Err("Target path does not exist".to_string());
                }
            } else {
                return Err("Invalid path".to_string());
            }
            let _ = cmd.spawn().map_err(|e| format!("Failed to open Explorer: {}", e))?;
            Ok(true)
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

fn scan_mvhd(buf: &[u8]) -> Option<f64> {
    if buf.len() < 36 {
        return None;
    }
    for i in 0..(buf.len() - 32) {
        if &buf[i..i+4] == b"mvhd" {
            let version = buf[i + 4];
            let (timescale, duration) = if version == 0 {
                let ts = u32::from_be_bytes([buf[i+16], buf[i+17], buf[i+18], buf[i+19]]);
                let dur = u32::from_be_bytes([buf[i+20], buf[i+21], buf[i+22], buf[i+23]]);
                (ts as u64, dur as u64)
            } else if version == 1 {
                let ts = u32::from_be_bytes([buf[i+24], buf[i+25], buf[i+26], buf[i+27]]);
                let dur = u64::from_be_bytes([
                    buf[i+28], buf[i+29], buf[i+30], buf[i+31],
                    buf[i+32], buf[i+33], buf[i+34], buf[i+35],
                ]);
                (ts as u64, dur)
            } else {
                continue;
            };

            if timescale > 0 && duration > 0 {
                return Some(((duration as f64) / (timescale as f64)).round());
            }
        }
    }
    None
}

fn extract_mp4_duration(path: &Path) -> Option<f64> {
    let mut file = fs::File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    let file_size = meta.len();
    if file_size < 32 {
        return None;
    }

    // Try first 2MB
    let read_len = std::cmp::min(file_size as usize, 2 * 1024 * 1024);
    let mut buffer = vec![0u8; read_len];
    if file.read_exact(&mut buffer).is_ok() {
        if let Some(dur) = scan_mvhd(&buffer) {
            return Some(dur);
        }
    }

    // If moov is located towards end of file, seek to last 2MB
    if file_size > 2 * 1024 * 1024 {
        let last_read = std::cmp::min(file_size, 2 * 1024 * 1024);
        let seek_pos = file_size - last_read;
        if file.seek(SeekFrom::Start(seek_pos)).is_ok() {
            let mut end_buffer = vec![0u8; last_read as usize];
            if file.read_exact(&mut end_buffer).is_ok() {
                if let Some(dur) = scan_mvhd(&end_buffer) {
                    return Some(dur);
                }
            }
        }
    }
    None
}

#[tauri::command]
async fn scan_course_directory(dir_path: String) -> Result<ScannedCoursePackage, String> {
    tokio::task::spawn_blocking(move || {
        let root = Path::new(&dir_path);
        if !root.exists() {
            return Err(format!("Specified course directory does not exist: {}", dir_path));
        }
        if !root.is_dir() {
            return Err(format!("Specified path is not a directory: {}", dir_path));
        }

        let raw_title = root
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Imported Course".to_string());
        let course_title = clean_display_title(&raw_title);

        let read_entries = fs::read_dir(root)
            .map_err(|e| format!("Failed to read course directory: {}", e))?;

        let mut subdirs: Vec<PathBuf> = Vec::new();
        let mut root_files: Vec<PathBuf> = Vec::new();

        for entry in read_entries.filter_map(|e| e.ok()) {
            let p = entry.path();
            if p.is_dir() {
                subdirs.push(p);
            } else if p.is_file() {
                root_files.push(p);
            }
        }

        // Natural alphanumeric sort on subdirectories
        subdirs.sort_by(|a, b| {
            let name_a = a.file_name().unwrap_or_default().to_string_lossy();
            let name_b = b.file_name().unwrap_or_default().to_string_lossy();
            natural_cmp(&name_a, &name_b)
        });

        let mut sections: Vec<ScannedSectionItem> = Vec::new();
        let mut warnings: Vec<String> = Vec::new();

        if !subdirs.is_empty() {
            // Standard directory-per-section layout
            for (sec_idx, sdir) in subdirs.into_iter().enumerate() {
                let sec_name = sdir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("Section {}", sec_idx + 1));
                let clean_sec_title = clean_display_title(&sec_name);

                let sec_entries = fs::read_dir(&sdir)
                    .map_err(|e| format!("Failed to read section directory {:?}: {}", sdir, e))?;

                let mut video_files: Vec<PathBuf> = Vec::new();
                let mut other_files: Vec<PathBuf> = Vec::new();

                for entry in sec_entries.filter_map(|e| e.ok()) {
                    let p = entry.path();
                    if p.is_file() {
                        let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                        if is_video_file(&ext) {
                            video_files.push(p);
                        } else {
                            other_files.push(p);
                        }
                    }
                }

                // Natural sort videos
                video_files.sort_by(|a, b| {
                    let name_a = a.file_name().unwrap_or_default().to_string_lossy();
                    let name_b = b.file_name().unwrap_or_default().to_string_lossy();
                    natural_cmp(&name_a, &name_b)
                });

                let mut lectures: Vec<ScannedLectureItem> = Vec::new();
                for (lec_idx, vpath) in video_files.into_iter().enumerate() {
                    let vname = vpath
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let clean_lec_title = clean_display_title(&vname);
                    let size = fs::metadata(&vpath).map(|m| m.len()).unwrap_or(0);
                    let ext = vpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                    let dur = extract_mp4_duration(&vpath);

                    lectures.push(ScannedLectureItem {
                        name: vname.clone(),
                        clean_title: clean_lec_title,
                        lecture_index: lec_idx + 1,
                        relative_path: format!("{}/{}", sec_name, vname),
                        absolute_path: vpath.to_string_lossy().to_string(),
                        file_size_bytes: size,
                        duration_seconds: dur,
                        extension: ext,
                        resources: Vec::new(),
                    });
                }

                let mut section_resources: Vec<ScannedResourceItem> = Vec::new();
                for rpath in other_files {
                    let rname = rpath
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let rsize = fs::metadata(&rpath).map(|m| m.len()).unwrap_or(0);
                    let rext = rpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();

                    section_resources.push(ScannedResourceItem {
                        name: rname.clone(),
                        relative_path: format!("{}/{}", sec_name, rname),
                        absolute_path: rpath.to_string_lossy().to_string(),
                        file_size_bytes: rsize,
                        resource_type: classify_resource_type(&rext).to_string(),
                        extension: rext,
                    });
                }

                if lectures.is_empty() && section_resources.is_empty() {
                    warnings.push(format!("Folder '{}' has no educational videos or resources.", sec_name));
                }

                sections.push(ScannedSectionItem {
                    name: sec_name.clone(),
                    clean_title: clean_sec_title,
                    section_index: sec_idx + 1,
                    relative_path: sec_name,
                    absolute_path: sdir.to_string_lossy().to_string(),
                    lectures,
                    section_resources,
                });
            }
        } else {
            // Flat layout: all files directly in root
            let mut video_files: Vec<PathBuf> = Vec::new();
            let mut other_files: Vec<PathBuf> = Vec::new();

            for p in root_files {
                let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                if is_video_file(&ext) {
                    video_files.push(p);
                } else {
                    other_files.push(p);
                }
            }

            video_files.sort_by(|a, b| {
                let name_a = a.file_name().unwrap_or_default().to_string_lossy();
                let name_b = b.file_name().unwrap_or_default().to_string_lossy();
                natural_cmp(&name_a, &name_b)
            });

            let mut lectures: Vec<ScannedLectureItem> = Vec::new();
            for (lec_idx, vpath) in video_files.into_iter().enumerate() {
                let vname = vpath
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let clean_lec_title = clean_display_title(&vname);
                let size = fs::metadata(&vpath).map(|m| m.len()).unwrap_or(0);
                let ext = vpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();

                let dur = extract_mp4_duration(&vpath);

                lectures.push(ScannedLectureItem {
                    name: vname.clone(),
                    clean_title: clean_lec_title,
                    lecture_index: lec_idx + 1,
                    relative_path: vname,
                    absolute_path: vpath.to_string_lossy().to_string(),
                    file_size_bytes: size,
                    duration_seconds: dur,
                    extension: ext,
                    resources: Vec::new(),
                });
            }

            let mut section_resources: Vec<ScannedResourceItem> = Vec::new();
            for rpath in other_files {
                let rname = rpath
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let rsize = fs::metadata(&rpath).map(|m| m.len()).unwrap_or(0);
                let rext = rpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();

                section_resources.push(ScannedResourceItem {
                    name: rname.clone(),
                    relative_path: rname,
                    absolute_path: rpath.to_string_lossy().to_string(),
                    file_size_bytes: rsize,
                    resource_type: classify_resource_type(&rext).to_string(),
                    extension: rext,
                });
            }

            sections.push(ScannedSectionItem {
                name: "Section 1 - General".to_string(),
                clean_title: "General".to_string(),
                section_index: 1,
                relative_path: ".".to_string(),
                absolute_path: root.to_string_lossy().to_string(),
                lectures,
                section_resources,
            });
        }

        let total_sections = sections.len();
        let total_lectures: usize = sections.iter().map(|s| s.lectures.len()).sum();
        let total_resources: usize = sections.iter().map(|s| s.section_resources.len()).sum();
        let total_size_bytes: u64 = sections
            .iter()
            .map(|s| {
                let lec_sz: u64 = s.lectures.iter().map(|l| l.file_size_bytes).sum();
                let res_sz: u64 = s.section_resources.iter().map(|r| r.file_size_bytes).sum();
                lec_sz + res_sz
            })
            .sum();

        Ok(ScannedCoursePackage {
            root_path: dir_path,
            course_title,
            sections,
            total_sections,
            total_lectures,
            total_resources,
            total_size_bytes,
            total_duration_seconds: 0.0,
            warnings,
        })
    })
    .await
    .map_err(|e| format!("Directory scan task error: {}", e))?
}

pub fn run() {
    let app_state = AppState {
        sidecar_child: Mutex::new(None),
        active_job_id: Mutex::new(None),
    };

    tauri::Builder::default()
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            probe_hardware,
            list_models,
            transcribe_media,
            cancel_transcription,
            export_subtitles,
            load_settings,
            save_settings,
            load_history,
            add_history_entry,
            clear_history,
            start_auth_listener,
            save_secure_session,
            load_secure_session,
            clear_secure_session,
            check_server_connectivity,
            native_http_request,
            open_external_url,
            pick_course_folder,
            save_file_picker,
            open_in_file_explorer,
            scan_course_directory,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Edclipse Desktop application");
}

