mod ai_cmd;
mod db_init;
mod export_cmd;
mod file_io;
mod font_cmd;
mod lan_sync;
mod map_cmd;
mod mcp_server;
mod portable_updater;
mod window_cmd;

use lan_sync::{LanSyncManaged, LanSyncRuntime};
use mcp_server::{McpServerManaged, McpServerRuntime};
use std::sync::Arc;
use window_cmd::MiniWindowManaged;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = db_init::build_migrations();
    let sync_runtime = Arc::new(LanSyncRuntime::new());
    let mcp_runtime = Arc::new(McpServerRuntime::new());
    let startup_sync = Arc::clone(&sync_runtime);

    let builder = tauri::Builder::default()
        .manage(LanSyncManaged(sync_runtime))
        .manage(McpServerManaged(mcp_runtime))
        .manage(MiniWindowManaged::new())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:inkisle.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .setup(move |_app| {
            tauri::async_runtime::spawn(async move {
                let _ = startup_sync.ensure_started().await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            font_cmd::list_custom_fonts,
            font_cmd::save_custom_font,
            font_cmd::read_custom_font,
            font_cmd::delete_custom_font,
            map_cmd::save_map_bg,
            map_cmd::read_map_bg,
            map_cmd::delete_map_bg,
            export_cmd::write_export_file,
            export_cmd::write_export_binary,
            export_cmd::write_export_folder,
            lan_sync::lan_sync_start,
            lan_sync::lan_sync_status,
            lan_sync::lan_sync_rescan,
            lan_sync::lan_sync_refresh_pin,
            lan_sync::lan_sync_pair_peer,
            lan_sync::lan_sync_pair_direct,
            lan_sync::lan_sync_broadcast_delta,
            lan_sync::lan_sync_drain_deltas,
            ai_cmd::ai_http_request,
            ai_cmd::ai_cli_detect,
            ai_cmd::ai_cli_run,
            mcp_server::mcp_server_status,
            mcp_server::mcp_server_start,
            mcp_server::mcp_server_stop,
            window_cmd::window_enter_mini_mode,
            window_cmd::window_exit_mini_mode,
            window_cmd::window_set_mini_always_on_top,
            window_cmd::window_resize_mini,
            window_cmd::window_start_drag,
            portable_updater::app_runtime_distribution,
            portable_updater::portable_self_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running InkIsle tauri application");
}
