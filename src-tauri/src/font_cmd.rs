use crate::file_io;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredFontMeta {
    pub file_name: String,
    pub family_name: String,
    pub format: String,
    pub size_bytes: u64,
}

fn fonts_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    Ok(base.join("fonts"))
}

fn is_allowed_font_ext(ext: &str) -> bool {
    matches!(ext, "ttf" | "otf" | "woff" | "woff2")
}

fn sanitize_file_name(raw: &str) -> Result<(String, String, String), String> {
    let base_name = Path::new(raw)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "无效的字体文件名".to_string())?;

    let ext = Path::new(base_name)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| "缺少字体文件扩展名".to_string())?;

    if !is_allowed_font_ext(&ext) {
        return Err("仅支持 .ttf / .otf / .woff / .woff2 字体文件".to_string());
    }

    let stem = Path::new(base_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("CustomFont");

    let clean_stem: String = stem
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let trimmed_stem = clean_stem.trim();
    if trimmed_stem.is_empty() {
        return Err("字体文件名不能为空".to_string());
    }

    let safe_file_name = format!("{trimmed_stem}.{ext}");
    Ok((safe_file_name, trimmed_stem.to_string(), ext))
}

#[tauri::command]
pub async fn list_custom_fonts(app: AppHandle) -> Result<Vec<StoredFontMeta>, String> {
    file_io::run(move || {
        let dir = fonts_dir(&app)?;
        let mut results = Vec::new();

        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(results),
            Err(e) => return Err(format!("读取字体目录失败: {e}")),
        };
        for entry in entries.flatten() {
            let name = entry.file_name();
            let Some(name_str) = name.to_str() else {
                continue;
            };
            if let Ok((safe_name, stem, ext)) = sanitize_file_name(name_str) {
                let Ok(meta) = entry.metadata() else { continue };
                if !meta.is_file() {
                    continue;
                }
                results.push(StoredFontMeta {
                    file_name: safe_name,
                    family_name: stem,
                    format: ext,
                    size_bytes: meta.len(),
                });
            }
        }

        results.sort_by(|a, b| a.family_name.cmp(&b.family_name));
        Ok(results)
    })
    .await
}

#[tauri::command]
pub async fn save_custom_font(
    app: AppHandle,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<StoredFontMeta, String> {
    if bytes.is_empty() {
        return Err("字体文件内容为空".to_string());
    }
    if bytes.len() > 40 * 1024 * 1024 {
        return Err("单个字体文件不能超过 40MB".to_string());
    }

    file_io::run(move || {
        let (safe_name, stem, ext) = sanitize_file_name(&file_name)?;
        let dir = fonts_dir(&app)?;
        fs::create_dir_all(&dir).map_err(|e| format!("无法创建字体目录: {e}"))?;
        file_io::write_atomic(&dir.join(&safe_name), &bytes)
            .map_err(|e| format!("保存字体文件失败: {e}"))?;
        Ok(StoredFontMeta {
            file_name: safe_name,
            family_name: stem,
            format: ext,
            size_bytes: bytes.len() as u64,
        })
    })
    .await
}

#[tauri::command]
pub async fn read_custom_font(app: AppHandle, file_name: String) -> Result<Vec<u8>, String> {
    file_io::run(move || {
        let (safe_name, _, _) = sanitize_file_name(&file_name)?;
        let path = fonts_dir(&app)?.join(safe_name);
        fs::read(path).map_err(|e| format!("读取字体文件失败: {e}"))
    })
    .await
}

#[tauri::command]
pub async fn delete_custom_font(app: AppHandle, file_name: String) -> Result<(), String> {
    file_io::run(move || {
        let (safe_name, _, _) = sanitize_file_name(&file_name)?;
        let path = fonts_dir(&app)?.join(safe_name);
        file_io::remove_if_exists(&path).map_err(|e| format!("删除字体文件失败: {e}"))
    })
    .await
}
