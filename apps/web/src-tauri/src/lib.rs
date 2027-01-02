mod catalog;
mod youtube;

/// Open a public page in the system browser.
///
/// Tauri's webview cannot hand a link to the OS on its own (that needs a plugin),
/// so the player's "open the original track page" actions would silently do
/// nothing in the desktop build. Only http/https URLs are accepted.
#[cfg(target_os = "windows")]
fn spawn_external(target: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    std::process::Command::new("cmd")
        .args(["/C", "start", "", target])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Не удалось открыть браузер: {error}"))
}

#[cfg(target_os = "macos")]
fn spawn_external(target: &str) -> Result<(), String> {
    std::process::Command::new("open")
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Не удалось открыть браузер: {error}"))
}

#[cfg(all(unix, not(target_os = "macos"), not(target_os = "android"), not(target_os = "ios")))]
fn spawn_external(target: &str) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Не удалось открыть браузер: {error}"))
}

#[cfg(any(target_os = "android", target_os = "ios", not(any(windows, unix))))]
fn spawn_external(_target: &str) -> Result<(), String> {
    Err("Открытие внешних ссылок на этой платформе не поддерживается.".to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(url.trim())
        .map_err(|error| format!("Некорректная ссылка: {error}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Разрешены только http/https ссылки.".to_string());
    }
    spawn_external(parsed.as_str())
}

#[cfg(desktop)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder
        .setup(|app| {
            let open_item = MenuItem::with_id(
                app,
                "open",
                "Открыть OpenMusic",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(
                app,
                "quit",
                "Выход",
                true,
                None::<&str>,
            )?;
            let menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("openmusic-tray")
                .menu(&menu)
                .tooltip("OpenMusic")
                .show_menu_on_left_click(false);

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        });

    builder
        .invoke_handler(tauri::generate_handler![
            catalog::search_catalog,
            catalog::search_ccmixter,
            catalog::fetch_catalog_page,
            catalog::probe_catalog_media,
            youtube::search_youtube_html,
            open_external
        ])
        .run(tauri::generate_context!())
        .expect("failed to start OpenMusic application");
}
