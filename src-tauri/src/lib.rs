use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{Manager, PhysicalPosition, PhysicalSize, RunEvent, WindowEvent};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct WindowGeometry {
    width: u32,
    height: u32,
    x: i32,
    y: i32,
}

fn geometry_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("window-state.json"))
}

fn load_window_geometry(app: &tauri::AppHandle) -> Option<WindowGeometry> {
    let path = geometry_path(app)?;
    let raw = fs::read_to_string(path).ok()?;
    let geom: WindowGeometry = serde_json::from_str(&raw).ok()?;
    if geom.width >= 960 && geom.height >= 660 {
        Some(geom)
    } else {
        None
    }
}

fn save_window_geometry(window: &tauri::Window) {
    let Ok(size) = window.outer_size() else {
        return;
    };
    let Ok(pos) = window.outer_position() else {
        return;
    };
    if size.width < 960 || size.height < 660 {
        return;
    }
    let Some(path) = geometry_path(window.app_handle()) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let payload = WindowGeometry {
        width: size.width,
        height: size.height,
        x: pos.x,
        y: pos.y,
    };
    if let Ok(json) = serde_json::to_string_pretty(&payload) {
        let _ = fs::write(path, json);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Some(geom) = load_window_geometry(app.handle()) {
                    let _ = window.set_size(PhysicalSize::new(geom.width, geom.height));
                    let _ = window.set_position(PhysicalPosition::new(geom.x, geom.y));
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Resized(_) | WindowEvent::Moved(_) => {
                save_window_geometry(window);
            }
            WindowEvent::CloseRequested { api, .. } => {
                save_window_geometry(window);
                #[cfg(target_os = "macos")]
                {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building KARM macOS desktop application");

    app.run(|app_handle, event| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Reopen { .. } = event {
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
    });
}
