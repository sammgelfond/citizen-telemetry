#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod actions;
mod cockpit;
mod controls;
mod dataforge;
mod frame;
mod game;
mod game_log;
mod game_tables;
mod hud_windows;
mod huds;
mod injuries;
mod keybinds;
mod keys;
mod log_writer;
mod logbook;
mod missions;
mod p4k;
mod packs;
mod preferences;
mod press;
mod schema;
mod server;
mod settings;
mod ship_images;
mod sounds;
mod telemetry;

use std::{path::PathBuf, thread};

use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const DEFAULT_ADDRESS: &str = "127.0.0.1:2942";

/// WebView2's files. Every window uses the same, and so one browser process.
pub fn webview_folder() -> PathBuf {
    settings::folder().join("webview")
}

/// `--address HOST:PORT`: the telemetry address shown at the start.
fn address_argument() -> String {
    let mut arguments = std::env::args().skip(1);
    while let Some(argument) = arguments.next() {
        if argument == "--address" {
            return arguments.next().unwrap_or_else(|| DEFAULT_ADDRESS.into());
        }
        if let Some(address) = argument.strip_prefix("--address=") {
            return address.into();
        }
    }
    DEFAULT_ADDRESS.into()
}

fn main() {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .expect("the async runtime starts");
    let (url, server) = runtime
        .block_on(server::start(address_argument(), settings::folder()))
        .expect("the local server starts");
    println!("{url}");

    let closing = server.clone();
    tauri::Builder::default()
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url.parse()?))
                .title("Star Citizen | Flight Telemetry")
                .inner_size(1440.0, 920.0)
                .min_inner_size(960.0, 640.0)
                // Tauri's own file drop would take the page's drag and drop (the editors) away.
                .disable_drag_drop_handler()
                .data_directory(webview_folder())
                .incognito(true)
                .build()?;
            let windows = hud_windows::HudWindows::new(app.handle().clone(), url.clone());
            thread::spawn(move || server.attach_windows(windows));
            Ok(())
        })
        .on_window_event(move |window, event| {
            // The HUDs close with the main window; a move in progress keeps its spots.
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                let (server, app) = (closing.clone(), window.app_handle().clone());
                thread::spawn(move || {
                    if let Err(server::Failure(_, problem)) = server.move_huds(false) {
                        eprintln!("{problem}");
                    }
                    server.keys.close();
                    server.logbook.close();
                    app.exit(0);
                });
            }
        })
        .build(tauri::generate_context!())
        .expect("the window opens")
        .run(|_, event| {
            // Tauri quits with its last window: wait for the thread above, which lets go of a key still down.
            if let RunEvent::ExitRequested { code: None, api, .. } = event {
                api.prevent_exit();
            }
        });
}
