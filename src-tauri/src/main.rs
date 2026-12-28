#![recursion_limit = "256"] // the state message is one large json!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod account;
mod actions;
mod app_log;
mod autostart;
mod backup;
mod clipboard;
mod cockpit;
mod controls;
mod crafting;
mod dashboards;
mod dataforge;
mod diagnostics;
mod feedback;
mod frame;
mod gallery;
mod game;
mod game_log;
mod game_tables;
mod hud_key;
mod hud_windows;
mod http_get;
mod huds;
mod hydrogen;
mod injuries;
mod keybinds;
mod keys;
mod log_writer;
mod logbook;
mod missions;
mod moving_in;
mod one_copy;
mod p4k;
mod packs;
mod party;
mod phone;
mod preferences;
mod press;
mod quantum;
mod rewards;
mod runs;
mod schema;
mod scmdb;
mod scmdb_sync;
mod server;
mod settings;
mod ship_images;
mod sounds;
mod stream_card;
mod stream_deck;
mod telemetry;
mod themes;
mod titles;
mod uex;
mod updates;
mod windows;
mod worlds;

use std::{path::PathBuf, sync::atomic::Ordering, thread};

use app_log::say;
use tauri::{Manager, RunEvent, WindowEvent};

const DEFAULT_ADDRESS: &str = "127.0.0.1:2942";

/// WebView2's files. Every window uses the same, and so one browser process.
pub fn webview_folder() -> PathBuf {
    settings::folder().join("webview")
}

/// WebView2's options, the same for every window: with others, a window does not open.
/// `--process-per-site`: one page process for all the windows, not one each, which saves about 30 MB a HUD.
/// The rest is what wry passes by itself, and no longer does once it is given options.
pub const WEBVIEW_OPTIONS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --process-per-site";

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

const NO_WEBVIEW: &str = "It needs Microsoft Edge WebView2, which is part of Windows 11. On Windows 10, install \
    the \"Evergreen\" runtime from https://developer.microsoft.com/microsoft-edge/webview2";

const ALREADY_RUNNING: &str = "Citizen Telemetry is already running, but its window could not be shown.\n\nIf you do \
    not see it, end CitizenTelemetry.exe in the Task Manager, then start it again.";

fn main() {
    let folder = settings::folder();
    let mut arguments = std::env::args_os().skip(1);
    if arguments.next().is_some_and(|argument| argument == updates::APPLY) {
        // Before the log: it is still the old app's.
        let pid = arguments.next().and_then(|pid| pid.to_str()?.parse().ok());
        if let Err(problem) = updates::apply(pid, arguments.next().map(PathBuf::from), &folder) {
            app_log::show_problem(&problem);
            std::process::exit(1);
        }
        return;
    }
    // Before the log and the settings: they are the first copy's.
    let first = match one_copy::start(&folder) {
        one_copy::Start::First(first) => first,
        one_copy::Start::Shown => return,
        one_copy::Start::Silent => {
            app_log::show_problem(ALREADY_RUNNING);
            std::process::exit(1);
        }
    };
    app_log::start(&folder);
    if settings::FOR_PLAYERS {
        moving_in::run(&folder, &settings::app_dir());
    }
    if let Err(problem) = run(folder.clone(), first) {
        app_log::show_failed_start(&problem, &folder);
        std::process::exit(1);
    }
}

/// After RESTORE: the new copy waits for this one to end (one_copy.rs).
fn start_again() {
    let arguments: Vec<_> = std::env::args().skip(1).collect();
    if let Err(problem) = std::env::current_exe().and_then(|exe| updates::launch(&exe, &arguments)) {
        say!("The app could not start again by itself: {problem}");
    }
}

fn run(folder: PathBuf, first: one_copy::FirstCopy) -> Result<(), String> {
    tauri::webview_version().map_err(|_| NO_WEBVIEW)?;
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|problem| problem.to_string())?;
    let (url, server) = runtime
        .block_on(server::start(address_argument(), folder))
        .map_err(|problem| format!("The local server did not start: {problem}"))?;
    println!("{url}");

    let closing = server.clone();
    tauri::Builder::default()
        .setup(move |app| {
            if let Err(problem) = server.open_main_window(app.handle().clone(), url.clone()) {
                app_log::show_failed_start(&format!("The window did not open: {problem}"), &server.folder);
                std::process::exit(1);
            }
            let shown = server.clone();
            thread::spawn(move || first.answer(|| shown.windows().is_some_and(|windows| windows.show_main())));
            let windows = hud_windows::HudWindows::new(app.handle().clone(), url.clone());
            thread::spawn(move || server.attach_huds(windows));
            Ok(())
        })
        .on_window_event(move |window, event| {
            let (Some(windows), label) = (closing.windows(), window.label()) else { return };
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => windows.moved(label),
                WindowEvent::Destroyed if label != windows::MAIN => windows.closed(label),
                // The others close with the main window; a move of the HUDs in progress keeps its spots.
                WindowEvent::Destroyed => {
                    // Forgotten at once: an app started now waits for this one to end, then takes its place.
                    windows.closed(label);
                    let (server, app) = (closing.clone(), window.app_handle().clone());
                    thread::spawn(move || {
                        if let Err(server::Failure(_, problem)) = server.move_huds(false) {
                            say!("{problem}");
                        }
                        if let Some(windows) = server.windows() {
                            windows.close_all();
                        }
                        server.keys.close();
                        server.logbook.close();
                        // Not before a restore: what is here is about to be replaced.
                        if !server.start_again.load(Ordering::Relaxed) {
                            server.account.close();
                        }
                        if server.start_again.load(Ordering::Relaxed) {
                            start_again();
                        }
                        app.exit(0);
                    });
                }
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .map_err(|problem| problem.to_string())?
        .run(|_, event| {
            // Tauri quits with its last window: wait for the thread above, which lets go of a key still down.
            if let RunEvent::ExitRequested { code: None, api, .. } = event {
                api.prevent_exit();
            }
        });
    Ok(())
}
