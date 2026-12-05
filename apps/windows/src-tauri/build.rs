use std::{path::PathBuf, process::Command};

/// Prepara os recursos Tauri, garante a compilação do TAP XAML da barra e configura as permissões locais.
fn main() {
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/taskbar_tap.cpp");
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/TokibiTaskbarTap.def");
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/build-taskbar-tap.ps1");

    #[cfg(windows)]
    {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let tap_dir = manifest_dir.join("../platform/windows/TokibiTaskbarTap");
        let script = tap_dir.join("build-taskbar-tap.ps1");
        let dll = tap_dir.join("bin/Tokibi.TaskbarTap.V4.dll");
        let cpp = tap_dir.join("taskbar_tap.cpp");
        let def = tap_dir.join("TokibiTaskbarTap.def");

        let up_to_date = dll
            .metadata()
            .ok()
            .and_then(|meta| meta.modified().ok())
            .is_some_and(|dll_time| {
                // Confere se cada fonte nativa permanece mais antiga que a DLL já gerada.
                [cpp, def].into_iter().all(|source| {
                    source
                        .metadata()
                        .ok()
                        .and_then(|meta| meta.modified().ok())
                        .is_some_and(|src_time| dll_time >= src_time)
                })
            });

        if !up_to_date {
            let status = Command::new("powershell")
                .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
                .arg(&script)
                .status()
                .expect("falha ao invocar build-taskbar-tap.ps1");
            assert!(
                status.success(),
                "falha ao compilar Tokibi.TaskbarTap.V4.dll"
            );
        }
    }

    let manifest = tauri_build::AppManifest::new();
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("falha ao preparar os recursos e permissões do Tokibi Desktop");
}
