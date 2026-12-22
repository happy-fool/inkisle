use crate::file_io;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn maps_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    Ok(base.join("maps"))
}

fn sanitize_map_file_name(raw: &str) -> Result<String, String> {
    let base_name = Path::new(raw)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "无效的底图文件名".to_string())?;

    let ext = Path::new(base_name)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| "缺少图片扩展名".to_string())?;

    if !matches!(ext.as_str(), "png" | "svg" | "jpg" | "jpeg" | "webp") {
        return Err("仅支持 PNG / SVG / JPG / WEBP 地图底图".to_string());
    }

    let stem = Path::new(base_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("world_map");
    let clean_stem: String = stem
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let trimmed = clean_stem.trim();
    if trimmed.is_empty() {
        return Err("底图文件名不能为空".to_string());
    }

    Ok(format!("{trimmed}.{ext}"))
}

#[tauri::command]
pub async fn save_map_bg(
    app: AppHandle,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    if bytes.is_empty() {
        return Err("底图文件内容为空".to_string());
    }
    if bytes.len() > 25 * 1024 * 1024 {
        return Err("底图文件不能超过 25MB".to_string());
    }

    file_io::run(move || {
        let safe_name = sanitize_map_file_name(&file_name)?;
        let dir = maps_dir(&app)?;
        fs::create_dir_all(&dir).map_err(|e| format!("无法创建地图目录: {e}"))?;
        file_io::write_atomic(&dir.join(&safe_name), &bytes)
            .map_err(|e| format!("保存底图失败: {e}"))?;
        Ok(format!("maps/{safe_name}"))
    })
    .await
}

#[tauri::command]
pub async fn read_map_bg(app: AppHandle, relative_path: String) -> Result<Vec<u8>, String> {
    file_io::run(move || {
        let safe_name = sanitize_map_file_name(&relative_path)?;
        let path = maps_dir(&app)?.join(safe_name);
        fs::read(path).map_err(|e| format!("读取底图失败: {e}"))
    })
    .await
}

#[tauri::command]
pub async fn delete_map_bg(app: AppHandle, relative_path: String) -> Result<(), String> {
    file_io::run(move || {
        let safe_name = sanitize_map_file_name(&relative_path)?;
        let path = maps_dir(&app)?.join(safe_name);
        file_io::remove_if_exists(&path).map_err(|e| format!("删除底图失败: {e}"))
    })
    .await
}
