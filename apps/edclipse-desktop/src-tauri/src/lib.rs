use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, State};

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

// Resolves path to Python sidecar venv executable
fn get_sidecar_python_path() -> PathBuf {
    // 1. Check relative to current executable location (for installed / standalone distribution)
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let candidates = [
                exe_dir.join("sidecar/venv/Scripts/python.exe"),
                exe_dir.join("resources/sidecar/venv/Scripts/python.exe"),
                exe_dir.join("../sidecar/venv/Scripts/python.exe"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 2. Check current working directory
    let mut path = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let candidate1 = path.join("sidecar/venv/Scripts/python.exe");
    if candidate1.exists() {
        return candidate1;
    }

    let candidate2 = path.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe");
    if candidate2.exists() {
        return candidate2;
    }

    // 3. Fallback search upwards
    for _ in 0..4 {
        let test_path = path.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe");
        if test_path.exists() {
            return test_path;
        }
        let test_path2 = path.join("sidecar/venv/Scripts/python.exe");
        if test_path2.exists() {
            return test_path2;
        }
        if let Some(parent) = path.parent() {
            path = parent.to_path_buf();
        } else {
            break;
        }
    }

    PathBuf::from("python")
}

fn get_sidecar_script_path() -> PathBuf {
    // 1. Check relative to current executable location
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let candidates = [
                exe_dir.join("sidecar/engine.py"),
                exe_dir.join("resources/sidecar/engine.py"),
                exe_dir.join("../sidecar/engine.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    let mut path = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    
    let candidate1 = path.join("sidecar/engine.py");
    if candidate1.exists() {
        return candidate1;
    }

    let candidate2 = path.join("apps/edclipse-desktop/sidecar/engine.py");
    if candidate2.exists() {
        return candidate2;
    }

    for _ in 0..4 {
        let test_path = path.join("apps/edclipse-desktop/sidecar/engine.py");
        if test_path.exists() {
            return test_path;
        }
        let test_path2 = path.join("sidecar/engine.py");
        if test_path2.exists() {
            return test_path2;
        }
        if let Some(parent) = path.parent() {
            path = parent.to_path_buf();
        } else {
            break;
        }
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

// ---------------------------------------------------------------------------
// TAURI COMMANDS
// ---------------------------------------------------------------------------

#[tauri::command]
async fn probe_hardware() -> Result<HardwareInfo, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Err(format!("Python sidecar not found at {:?}", python));
    }

    let mut child = Command::new(&python)
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar: {}", e))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open sidecar stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open sidecar stdout")?;
    let mut reader = BufReader::new(stdout);

    // Read ready handshake
    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;

    // Send probe_hardware
    let cmd = serde_json::json!({
        "command": "probe_hardware",
        "id": "hw-1"
    });
    writeln!(stdin, "{}", cmd.to_string()).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;

    // Read response
    line.clear();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;

    let val: serde_json::Value = serde_json::from_str(&line).map_err(|e| e.to_string())?;
    let hw: HardwareInfo = serde_json::from_value(val["data"].clone())
        .map_err(|e| format!("Failed to deserialize hardware info: {}", e))?;

    let _ = child.kill();
    Ok(hw)
}

#[tauri::command]
async fn list_models() -> Result<Vec<WhisperModelItem>, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    let mut child = Command::new(&python)
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar: {}", e))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open stdout")?;
    let mut reader = BufReader::new(stdout);

    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?; // handshake

    let cmd = serde_json::json!({
        "command": "list_models",
        "id": "models-1"
    });
    writeln!(stdin, "{}", cmd.to_string()).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;

    line.clear();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;

    let val: serde_json::Value = serde_json::from_str(&line).map_err(|e| e.to_string())?;
    let items: Vec<WhisperModelItem> = serde_json::from_value(val["data"].clone())
        .map_err(|e| format!("Failed to deserialize model list: {}", e))?;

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

    let mut child = Command::new(&python)
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch sidecar: {}", e))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open sidecar stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open sidecar stdout")?;
    let mut reader = BufReader::new(stdout);

    // Handshake
    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;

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
        let bytes = reader.read_line(&mut line).map_err(|e| e.to_string())?;
        if bytes == 0 {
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
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Edclipse Desktop application");
}

