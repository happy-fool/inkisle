use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, State};

#[cfg(desktop)]
use tauri::{
    LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Position, Size,
};

#[derive(Debug, Clone)]
#[cfg(desktop)]
struct SavedWindowBounds {
    was_maximized: bool,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

pub struct MiniWindowManaged {
    #[cfg(desktop)]
    saved_bounds: Mutex<Option<SavedWindowBounds>>,
    #[cfg(desktop)]
    last_mini_logical_size: Mutex<(f64, f64)>,
    is_mini: Mutex<bool>,
    always_on_top: Mutex<bool>,
}

impl MiniWindowManaged {
    pub fn new() -> Self {
        Self {
            #[cfg(desktop)]
            saved_bounds: Mutex::new(None),
            #[cfg(desktop)]
            last_mini_logical_size: Mutex::new((480.0, 620.0)),
            is_mini: Mutex::new(false),
            always_on_top: Mutex::new(true),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MiniWindowStatus {
    pub active: bool,
    pub always_on_top: bool,
    pub supported: bool,
}

#[tauri::command]
pub fn window_enter_mini_mode(
    app: AppHandle,
    state: State<'_, MiniWindowManaged>,
    width: Option<f64>,
    height: Option<f64>,
    always_on_top: Option<bool>,
) -> Result<MiniWindowStatus, String> {
    let pin = always_on_top.unwrap_or(true);

    #[cfg(desktop)]
    {
        let window = app
            .get_webview_window("main")
            .ok_or_else(|| "未找到主窗口".to_string())?;

        let already_mini = state.is_mini.lock().map(|g| *g).unwrap_or(false);
        if !already_mini {
            let was_maximized = window.is_maximized().unwrap_or(false);
            let pos = window
                .outer_position()
                .unwrap_or(PhysicalPosition::new(120, 80));
            let size = window
                .outer_size()
                .unwrap_or(PhysicalSize::new(1280, 840));
            if let Ok(mut guard) = state.saved_bounds.lock() {
                *guard = Some(SavedWindowBounds {
                    was_maximized,
                    x: pos.x,
                    y: pos.y,
                    width: size.width,
                    height: size.height,
                });
            }
            if was_maximized {
                let _ = window.unmaximize();
            }
        }

        let (fallback_w, fallback_h) = state
            .last_mini_logical_size
            .lock()
            .map(|g| *g)
            .unwrap_or((480.0, 620.0));
        let target_w = width.unwrap_or(fallback_w).clamp(340.0, 900.0);
        let target_h = height.unwrap_or(fallback_h).clamp(380.0, 1080.0);
        if let Ok(mut guard) = state.last_mini_logical_size.lock() {
            *guard = (target_w, target_h);
        }

        let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(340.0, 380.0))));
        let _ = window.set_decorations(false);
        let _ = window.set_size(Size::Logical(LogicalSize::new(target_w, target_h)));
        let _ = window.set_always_on_top(pin);

        // 首次进入小窗时默认贴靠当前屏幕右侧舒适区，方便对照参考资料写作
        if !already_mini {
            if let Ok(Some(monitor)) = window.current_monitor() {
                let scale = monitor.scale_factor().max(1.0);
                let mon_pos = monitor.position();
                let mon_size = monitor.size();
                let mon_x = mon_pos.x as f64 / scale;
                let mon_y = mon_pos.y as f64 / scale;
                let mon_w = mon_size.width as f64 / scale;
                let mon_h = mon_size.height as f64 / scale;
                let x = (mon_x + mon_w - target_w - 36.0).max(mon_x + 24.0);
                let y = (mon_y + (mon_h - target_h) * 0.42).max(mon_y + 28.0);
                let _ = window.set_position(Position::Logical(LogicalPosition::new(x, y)));
            }
        }

        if let Ok(mut g) = state.is_mini.lock() {
            *g = true;
        }
        if let Ok(mut g) = state.always_on_top.lock() {
            *g = pin;
        }

        return Ok(MiniWindowStatus {
            active: true,
            always_on_top: pin,
            supported: true,
        });
    }

    #[cfg(not(desktop))]
    {
        let _ = (app, width, height);
        if let Ok(mut g) = state.is_mini.lock() {
            *g = true;
        }
        if let Ok(mut g) = state.always_on_top.lock() {
            *g = pin;
        }
        Ok(MiniWindowStatus {
            active: true,
            always_on_top: false,
            supported: false,
        })
    }
}

#[tauri::command]
pub fn window_exit_mini_mode(
    app: AppHandle,
    state: State<'_, MiniWindowManaged>,
) -> Result<MiniWindowStatus, String> {
    #[cfg(desktop)]
    {
        let window = app
            .get_webview_window("main")
            .ok_or_else(|| "未找到主窗口".to_string())?;

        // 记住退出前用户手动拖改过的小窗尺寸
        if let (Ok(size), Ok(scale)) = (window.outer_size(), window.scale_factor()) {
            let s = scale.max(1.0);
            let lw = (size.width as f64 / s).clamp(340.0, 900.0);
            let lh = (size.height as f64 / s).clamp(380.0, 1080.0);
            if let Ok(mut guard) = state.last_mini_logical_size.lock() {
                *guard = (lw, lh);
            }
        }

        let _ = window.set_always_on_top(false);
        let _ = window.set_decorations(true);
        let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(420.0, 640.0))));

        let saved = state.saved_bounds.lock().ok().and_then(|mut g| g.take());
        if let Some(bounds) = saved {
            let _ = window.set_size(Size::Physical(PhysicalSize::new(
                bounds.width.max(420),
                bounds.height.max(640),
            )));
            let _ = window.set_position(Position::Physical(PhysicalPosition::new(
                bounds.x, bounds.y,
            )));
            if bounds.was_maximized {
                let _ = window.maximize();
            }
        } else {
            let _ = window.set_size(Size::Logical(LogicalSize::new(1280.0, 840.0)));
        }

        if let Ok(mut g) = state.is_mini.lock() {
            *g = false;
        }
        return Ok(MiniWindowStatus {
            active: false,
            always_on_top: false,
            supported: true,
        });
    }

    #[cfg(not(desktop))]
    {
        let _ = app;
        if let Ok(mut g) = state.is_mini.lock() {
            *g = false;
        }
        Ok(MiniWindowStatus {
            active: false,
            always_on_top: false,
            supported: false,
        })
    }
}

#[tauri::command]
pub fn window_set_mini_always_on_top(
    app: AppHandle,
    state: State<'_, MiniWindowManaged>,
    always_on_top: bool,
) -> Result<bool, String> {
    if let Ok(mut g) = state.always_on_top.lock() {
        *g = always_on_top;
    }
    #[cfg(desktop)]
    {
        if let Some(window) = app.get_webview_window("main") {
            window
                .set_always_on_top(always_on_top)
                .map_err(|e| format!("设置窗口置顶失败: {e}"))?;
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
    }
    Ok(always_on_top)
}

#[tauri::command]
pub fn window_resize_mini(
    app: AppHandle,
    state: State<'_, MiniWindowManaged>,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let w = width.clamp(340.0, 900.0);
    let h = height.clamp(380.0, 1080.0);
    #[cfg(desktop)]
    {
        if let Ok(mut guard) = state.last_mini_logical_size.lock() {
            *guard = (w, h);
        }
        if let Some(window) = app.get_webview_window("main") {
            window
                .set_size(Size::Logical(LogicalSize::new(w, h)))
                .map_err(|e| format!("调整小窗尺寸失败: {e}"))?;
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, state, w, h);
    }
    Ok(())
}

#[tauri::command]
pub fn window_start_drag(app: AppHandle) -> Result<(), String> {
    #[cfg(desktop)]
    {
        if let Some(window) = app.get_webview_window("main") {
            window
                .start_dragging()
                .map_err(|e| format!("拖动窗口失败: {e}"))?;
        }
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
    }
    Ok(())
}
