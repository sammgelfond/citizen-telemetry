use std::{env, fs, path::Path};

use prost::Message;

fn main() {
    // The app's own telemetry schema, for when the game's cannot be read.
    println!("cargo:rerun-if-changed=../proto/sc_telemetry_v1.proto");
    let set = protox::compile(["sc_telemetry_v1.proto"], ["../proto"]).expect("the telemetry schema compiles");
    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("telemetry.bin");
    fs::write(out, set.encode_to_vec()).unwrap();

    println!("cargo:rerun-if-changed=../web/dist");
    let windows = tauri_build::WindowsAttributes::new().window_icon_path("../assets/app.ico");
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows)).expect("tauri build");
}
