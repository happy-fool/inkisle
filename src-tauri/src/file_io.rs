use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

pub async fn run<T: Send + 'static>(
    task: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|e| format!("文件操作任务失败：{e}"))?
}

pub fn write_atomic(target: &Path, bytes: &[u8]) -> io::Result<()> {
    replace_with(target, |file| file.write_all(bytes))
}

fn replace_with(target: &Path, write: impl FnOnce(&mut File) -> io::Result<()>) -> io::Result<()> {
    // 同目录暂存，确保跨盘导出也能通过一次重命名替换旧稿。
    let temp = target.with_file_name(format!(".inkisle-{:032x}.tmp", rand::random::<u128>()));
    let mut file = File::create_new(&temp)?;
    let result = write(&mut file).and_then(|_| file.sync_data());
    drop(file);
    let result = result.and_then(|_| fs::rename(&temp, target));
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

pub fn remove_if_exists(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

#[cfg(test)]
pub fn test_dir() -> std::path::PathBuf {
    let path = std::env::temp_dir().join(format!("inkisle-{:032x}", rand::random::<u128>()));
    fs::create_dir(&path).unwrap();
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_write_preserves_previous_file_and_cleans_temp() {
        let dir = test_dir();
        let path = dir.join("原稿.md");
        fs::write(&path, "旧稿").unwrap();
        let result = replace_with(&path, |file| {
            file.write_all(b"incomplete")?;
            Err(io::Error::other("simulated write failure"))
        });
        assert!(result.is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "旧稿");
        write_atomic(&path, "新稿".as_bytes()).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "新稿");
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
