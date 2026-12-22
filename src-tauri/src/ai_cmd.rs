use serde::Serialize;
use std::collections::HashMap;
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

static SECURE_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static INSECURE_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn build_client(allow_insecure: bool) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(120))
        .pool_idle_timeout(Duration::from_secs(15))
        .pool_max_idle_per_host(2)
        .tcp_keepalive(Duration::from_secs(20));

    if allow_insecure {
        builder = builder.danger_accept_invalid_certs(true);
    }

    builder
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败：{e}"))
}

fn get_client(allow_insecure: bool) -> Result<&'static reqwest::Client, String> {
    if allow_insecure {
        if let Some(c) = INSECURE_CLIENT.get() {
            return Ok(c);
        }
        let created = build_client(true)?;
        let _ = INSECURE_CLIENT.set(created);
        Ok(INSECURE_CLIENT.get().expect("insecure client initialized"))
    } else {
        if let Some(c) = SECURE_CLIENT.get() {
            return Ok(c);
        }
        let created = build_client(false)?;
        let _ = SECURE_CLIENT.set(created);
        Ok(SECURE_CLIENT.get().expect("secure client initialized"))
    }
}

#[derive(Debug, Serialize)]
pub struct AiHttpResponse {
    pub status: u16,
    pub body: String,
}

#[tauri::command]
pub async fn ai_http_request(
    method: String,
    url: String,
    headers: HashMap<String, String>,
    body: Option<String>,
    allow_insecure: Option<bool>,
) -> Result<AiHttpResponse, String> {
    let trimmed_url = url.trim();
    if !trimmed_url.starts_with("http://") && !trimmed_url.starts_with("https://") {
        return Err("接口地址必须以 http:// 或 https:// 开头".to_string());
    }

    let client = get_client(allow_insecure.unwrap_or(false))?;

    let req_method = reqwest::Method::from_bytes(method.trim().to_uppercase().as_bytes())
        .map_err(|e| format!("无效的 HTTP 方法：{e}"))?;

    // 允许同一模型端点的连续请求使用连接池。
    let mut req = client.request(req_method, trimmed_url);
    for (k, v) in headers {
        req = req.header(k, v);
    }
    if let Some(b) = body {
        req = req.body(b);
    }

    let resp = req.send().await.map_err(|e| {
        let kind = if e.is_timeout() {
            "请求超时（超过 120 秒）"
        } else if e.is_connect() {
            "无法连接目标主机或端口"
        } else {
            "网络传输异常"
        };
        format!("{kind}：{}", e.without_url())
    })?;

    let status = resp.status().as_u16();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取接口响应体失败：{e}"))?;

    Ok(AiHttpResponse { status, body: text })
}

/* ==================== 本机官方 Codex CLI / Gemini CLI 只读沙箱调用 ==================== */

#[derive(Debug, Serialize)]
pub struct AiCliDetectResult {
    pub found: bool,
    pub version: Option<String>,
    pub detail: String,
}

fn build_cli_command(tool: &str, args: &[&str]) -> tokio::process::Command {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = tokio::process::Command::new("cmd");
        cmd.arg("/C").arg(tool);
        for a in args {
            cmd.arg(a);
        }
        // 避免 Windows 弹出黑框控制台窗口
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(target_os = "windows"))]
    {
        let mut cmd = tokio::process::Command::new(tool);
        for a in args {
            cmd.arg(a);
        }
        cmd
    }
}

#[tauri::command]
pub async fn ai_cli_detect(tool: String) -> Result<AiCliDetectResult, String> {
    let bin = match tool.as_str() {
        "codex" => "codex",
        "gemini" => "gemini",
        _ => return Err("仅支持检测 codex 或 gemini 官方 CLI".to_string()),
    };

    let output = tokio::time::timeout(
        Duration::from_secs(10),
        build_cli_command(bin, &["--version"])
            .kill_on_drop(true)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output(),
    )
    .await;

    match output {
        Ok(Ok(out)) if out.status.success() => {
            let ver = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let fallback = String::from_utf8_lossy(&out.stderr).trim().to_string();
            let resolved = if !ver.is_empty() { ver } else { fallback };
            Ok(AiCliDetectResult {
                found: true,
                version: Some(resolved.clone()),
                detail: format!("已检测到本机 {bin} CLI（{resolved}）"),
            })
        }
        Ok(Ok(out)) => {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Ok(AiCliDetectResult {
                found: false,
                version: None,
                detail: if err.is_empty() {
                    format!("未找到 {bin} CLI，请先安装并在终端完成登录")
                } else {
                    format!("未找到 {bin} CLI：{err}")
                },
            })
        }
        Ok(Err(e)) => Ok(AiCliDetectResult {
            found: false,
            version: None,
            detail: format!("无法启动 {bin} CLI：{e}"),
        }),
        Err(_) => Ok(AiCliDetectResult {
            found: false,
            version: None,
            detail: format!("检测 {bin} CLI 超时"),
        }),
    }
}

#[tauri::command]
pub async fn ai_cli_run(
    tool: String,
    model: Option<String>,
    prompt: String,
) -> Result<String, String> {
    let bin = match tool.as_str() {
        "codex" => "codex",
        "gemini" => "gemini",
        _ => return Err("仅支持调用 codex 或 gemini 官方 CLI".to_string()),
    };

    // 在空临时目录中以只读沙箱运行，不接触工程源码也不读取任何凭证
    let sandbox_dir = std::env::temp_dir().join("inkisle-cli-sandbox");
    std::fs::create_dir_all(&sandbox_dir).map_err(|e| format!("创建临时工作目录失败：{e}"))?;

    let trimmed_model = model.unwrap_or_default().trim().to_string();
    let out_file = sandbox_dir.join(format!("out-{:032x}.txt", rand::random::<u128>()));

    let mut args_owned: Vec<String> = Vec::new();
    if bin == "codex" {
        args_owned.push("exec".to_string());
        args_owned.push("--sandbox".to_string());
        args_owned.push("read-only".to_string());
        args_owned.push("--skip-git-repo-check".to_string());
        if !trimmed_model.is_empty() {
            args_owned.push("-m".to_string());
            args_owned.push(trimmed_model);
        }
        args_owned.push("-o".to_string());
        args_owned.push(out_file.to_string_lossy().to_string());
        args_owned.push(prompt);
    } else {
        if !trimmed_model.is_empty() {
            args_owned.push("-m".to_string());
            args_owned.push(trimmed_model);
        }
        args_owned.push("-p".to_string());
        args_owned.push(prompt);
    }

    let arg_refs: Vec<&str> = args_owned.iter().map(|s| s.as_str()).collect();
    let mut cmd = build_cli_command(bin, &arg_refs);
    cmd.current_dir(&sandbox_dir)
        .kill_on_drop(true)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let run = tokio::time::timeout(Duration::from_secs(120), cmd.output()).await;
    let file_text = if bin == "codex" {
        let text = std::fs::read_to_string(&out_file).unwrap_or_default();
        let _ = std::fs::remove_file(&out_file);
        text
    } else {
        String::new()
    };
    let output = run
        .map_err(|_| format!("调用本机 {bin} CLI 超时（超过 120 秒）"))?
        .map_err(|e| format!("无法启动本机 {bin} CLI（请确认已安装并加入 PATH）：{e}"))?;

    if output.status.success() && !file_text.trim().is_empty() {
        return Ok(file_text.trim().to_string());
    }

    let stdout_text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr_text = String::from_utf8_lossy(&output.stderr).trim().to_string();

    if !output.status.success() {
        return Err(if !stderr_text.is_empty() {
            format!("{bin} CLI 返回错误：{stderr_text}")
        } else if !stdout_text.is_empty() {
            format!("{bin} CLI 返回错误：{stdout_text}")
        } else {
            format!("{bin} CLI 退出失败（状态码 {:?}）", output.status.code())
        });
    }

    if stdout_text.is_empty() {
        return Err(format!("{bin} CLI 执行完成但未输出正文内容"));
    }

    Ok(stdout_text)
}
