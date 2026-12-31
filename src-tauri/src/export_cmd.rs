use crate::file_io;
use serde::Deserialize;
use std::collections::HashSet;
use std::fs;
use std::path::Path;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportFileEntry {
    pub file_name: String,
    pub content: String,
}

#[tauri::command]
pub async fn write_export_file(path: String, content: String) -> Result<String, String> {
    file_io::run(move || {
        let target = Path::new(&path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目标目录失败: {e}"))?;
        }
        file_io::write_atomic(target, content.as_bytes())
            .map_err(|e| format!("写入导出文件失败: {e}"))?;
        Ok(path)
    })
    .await
}

#[tauri::command]
pub async fn write_export_binary(path: String, bytes: Vec<u8>) -> Result<String, String> {
    file_io::run(move || {
        let target = Path::new(&path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目标目录失败: {e}"))?;
        }
        file_io::write_atomic(target, &bytes)
            .map_err(|e| format!("写入二进制导出文件失败: {e}"))?;
        Ok(path)
    })
    .await
}

#[tauri::command]
pub async fn write_export_folder(
    dir_path: String,
    files: Vec<ExportFileEntry>,
) -> Result<usize, String> {
    file_io::run(move || export_chapters(Path::new(&dir_path), files)).await
}

fn export_chapters(base: &Path, mut files: Vec<ExportFileEntry>) -> Result<usize, String> {
    // 写入前检查整批文件名，避免 Windows 上因大小写或非法字符清理导致章节相互覆盖。
    let mut names = HashSet::with_capacity(files.len());
    for entry in &mut files {
        entry.file_name.retain(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        });
        let trimmed = entry.file_name.trim_start().trim_end_matches([' ', '.']);
        if trimmed.is_empty() {
            return Err("章节文件名不能为空".to_string());
        }
        if !names.insert(trimmed.to_lowercase()) {
            return Err(format!("章节文件名重复：{trimmed}，请调整后重新导出"));
        }
        entry.file_name = trimmed.to_owned();
    }

    fs::create_dir_all(base).map_err(|e| format!("创建导出文件夹失败: {e}"))?;
    let total = files.len();
    for (written, entry) in files.into_iter().enumerate() {
        let name = entry.file_name;
        file_io::write_atomic(&base.join(&name), entry.content.as_bytes())
            .map_err(|e| format!("已导出 {written}/{total} 份，写入 {name} 失败: {e}"))?;
    }
    Ok(total)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chapter(name: &str) -> ExportFileEntry {
        ExportFileEntry {
            file_name: name.into(),
            content: "章节正文".into(),
        }
    }

    #[test]
    fn invalid_or_colliding_names_are_rejected_before_writing() {
        let dir = file_io::test_dir();
        for bad_name in ["<第1章>.MD", "第1章.md. ", "../"] {
            assert!(export_chapters(&dir, vec![chapter("第1章.md"), chapter(bad_name)]).is_err());
        }
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn reexport_updates_existing_chapters() {
        let dir = file_io::test_dir();
        fs::write(dir.join("第1章.md"), "旧稿").unwrap();
        let count = export_chapters(&dir, vec![chapter("第1章.md"), chapter("第2章.md")]).unwrap();
        assert_eq!(count, 2);
        for name in ["第1章.md", "第2章.md"] {
            let path = dir.join(name);
            assert_eq!(fs::read_to_string(&path).unwrap(), "章节正文");
            fs::remove_file(path).unwrap();
        }
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn folder_error_reports_completed_chapters_and_cleans_temp() {
        let dir = file_io::test_dir();
        fs::create_dir(dir.join("第2章.md")).unwrap();
        let error =
            export_chapters(&dir, vec![chapter("第1章.md"), chapter("第2章.md")]).unwrap_err();
        assert!(error.contains("1/2"));
        assert!(error.contains("第2章.md"));
        fs::remove_file(dir.join("第1章.md")).unwrap();
        fs::remove_dir(dir.join("第2章.md")).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
