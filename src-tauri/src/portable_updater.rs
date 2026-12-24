use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDistributionInfo {
    pub is_portable: bool,
    pub exe_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortableUpdateProgress {
    pub downloaded: u64,
    pub total: u64,
    pub percent: u8,
}

#[cfg(target_os = "windows")]
fn detect_is_portable(exe_path: &std::path::Path) -> bool {
    let lower_name = exe_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if lower_name.contains("portable") {
        return true;
    }
    if let Some(dir) = exe_path.parent() {
        // NSIS 安装版同目录通常存在 uninstall.exe
        if dir.join("uninstall.exe").exists() {
            return false;
        }
        let lower_dir = dir.to_string_lossy().to_ascii_lowercase();
        if lower_dir.contains("\\program files\\")
            || lower_dir.contains("\\program files (x86)\\")
            || lower_dir.ends_with("\\appdata\\local\\inkisle")
        {
            return false;
        }
    }
    true
}

#[tauri::command]
pub fn app_runtime_distribution() -> RuntimeDistributionInfo {
    let exe = std::env::current_exe().ok();
    let exe_path = exe
        .as_ref()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    #[cfg(target_os = "windows")]
    let is_portable = exe.as_deref().map(detect_is_portable).unwrap_or(false);

    #[cfg(not(target_os = "windows"))]
    let is_portable = false;

    RuntimeDistributionInfo {
        is_portable,
        exe_path,
    }
}

#[tauri::command]
pub async fn portable_self_update(
    app: AppHandle,
    download_url: String,
) -> Result<(), String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, download_url);
        return Err("仅 Windows 便携版支持原地自动替换更新".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use std::io::Write;
        use std::os::windows::process::CommandExt;

        let trimmed = download_url.trim();
        let allowed_prefix = "https://github.com/happy-fool/inkisle/releases/";
        if !trimmed.starts_with(allowed_prefix) {
            return Err("拒绝下载非官方仓库发行版地址".to_string());
        }

        let current_exe = std::env::current_exe()
            .map_err(|e| format!("无法获取当前程序路径: {e}"))?;
        let exe_dir = current_exe
            .parent()
            .ok_or_else(|| "无法解析当前程序目录".to_string())?;
        let staging_path = exe_dir.join(".inkisle_portable_update.exe.tmp");

        let client = reqwest::Client::builder()
            .user_agent("InkIsle-Portable-Updater/0.7")
            .build()
            .map_err(|e| format!("初始化下载客户端失败: {e}"))?;

        let mut resp = client
            .get(trimmed)
            .send()
            .await
            .map_err(|e| format!("连接更新服务器失败: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("下载便携版失败，HTTP 状态 {}", resp.status()));
        }

        let total = resp.content_length().unwrap_or(0);
        let mut file = std::fs::File::create(&staging_path)
            .map_err(|e| format!("无法在当前目录写入临时更新文件（可能缺少写权限）: {e}"))?;

        let mut downloaded: u64 = 0;
        let mut header_checked = false;
        let mut last_percent: u8 = 0;

        while let Some(chunk) = resp
            .chunk()
            .await
            .map_err(|e| format!("下载流中断: {e}"))?
        {
            if !header_checked {
                if chunk.len() < 2 || chunk[0] != b'M' || chunk[1] != b'Z' {
                    let _ = std::fs::remove_file(&staging_path);
                    return Err("下载到的文件不是有效的 Windows 可执行程序".to_string());
                }
                header_checked = true;
            }
            file.write_all(&chunk)
                .map_err(|e| format!("写入临时更新文件失败: {e}"))?;
            downloaded += chunk.len() as u64;
            let pct = if total > 0 {
                ((downloaded.saturating_mul(99)) / total).min(99) as u8
            } else {
                50
            };
            if pct != last_percent || downloaded == total {
                last_percent = pct;
                let _ = app.emit(
                    "portable-update-progress",
                    PortableUpdateProgress {
                        downloaded,
                        total,
                        percent: pct,
                    },
                );
            }
        }

        file.flush()
            .map_err(|e| format!("刷盘临时更新文件失败: {e}"))?;
        drop(file);

        if downloaded < 2 * 1024 * 1024 {
            let _ = std::fs::remove_file(&staging_path);
            return Err("下载文件体积异常，已中止替换以保护原程序".to_string());
        }

        let _ = app.emit(
            "portable-update-progress",
            PortableUpdateProgress {
                downloaded,
                total: total.max(downloaded),
                percent: 100,
            },
        );

        let script_path = std::env::temp_dir().join("inkisle_portable_swap.cmd");
        let cur_str = current_exe.to_string_lossy().replace('"', "");
        let stg_str = staging_path.to_string_lossy().replace('"', "");
        let script = format!(
            "@echo off\r\nchcp 65001 >nul\r\nset \"CUR={cur_str}\"\r\nset \"NEW={stg_str}\"\r\nfor /L %%i in (1,1,30) do (\r\n  move /Y \"%NEW%\" \"%CUR%\" >nul 2>&1\r\n  if not exist \"%NEW%\" goto launched\r\n  ping 127.0.0.1 -n 2 >nul\r\n)\r\n:launched\r\nstart \"\" \"%CUR%\"\r\ndel \"%~f0\" >nul 2>&1\r\n"
        );
        std::fs::write(&script_path, script)
            .map_err(|e| format!("无法生成便携版替换脚本: {e}"))?;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        std::process::Command::new("cmd.exe")
            .args(["/C", &script_path.to_string_lossy()])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("无法启动原地替换进程: {e}"))?;

        app.exit(0);
        Ok(())
    }
}
