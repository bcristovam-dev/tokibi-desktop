use std::{path::PathBuf, process::Command};

/// Arquivo local, fora do Git, com o registro do Tokibi no Google e na Microsoft.
const ACCOUNTS_FILE: &str = ".env.contas";
/// Nomes aceitos nele e nas variáveis de ambiente.
const ACCOUNT_KEYS: [&str; 3] = ["TOKIBI_GOOGLE_CLIENT_ID", "TOKIBI_GOOGLE_CLIENT_SECRET", "TOKIBI_MICROSOFT_CLIENT_ID"];

/// Leva o registro do Tokibi em cada serviço para dentro do programa. Sem ele, o botão de entrar não aparece.
fn include_accounts() {
    // O arquivo nasce do exemplo, vazio. Vigiar um que não existe faria o app inteiro compilar de novo a cada vez.
    if std::fs::metadata(ACCOUNTS_FILE).is_ok() || std::fs::copy(".env.example", ACCOUNTS_FILE).is_ok() {
        println!("cargo:rerun-if-changed={ACCOUNTS_FILE}");
    }
    let saved = std::fs::read_to_string(ACCOUNTS_FILE).unwrap_or_default();
    for key in ACCOUNT_KEYS {
        println!("cargo:rerun-if-env-changed={key}");
        let line = saved.lines().find_map(|line| line.trim().strip_prefix(key)?.trim_start().strip_prefix('=').map(str::to_owned));
        let value = std::env::var(key).ok().or(line).unwrap_or_default();
        let value = value.trim().trim_matches('"');
        // Só o que um código desses pode ter. Uma quebra de linha viraria outra instrução para o Cargo.
        if !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.')) {
            println!("cargo:rustc-env={key}={value}");
        }
    }
}

/// Prepara os recursos Tauri, garante a compilação do TAP XAML da barra e configura as permissões locais.
fn main() {
    include_accounts();
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/taskbar_tap.cpp");
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/TokibiTaskbarTap.def");
    println!("cargo:rerun-if-changed=../platform/windows/TokibiTaskbarTap/build-taskbar-tap.ps1");

    #[cfg(windows)]
    {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let tap_dir = manifest_dir.join("../platform/windows/TokibiTaskbarTap");
        let script = tap_dir.join("build-taskbar-tap.ps1");
        let dll = tap_dir.join("bin/Tokibi.TaskbarTap.V8.dll");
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
                "falha ao compilar Tokibi.TaskbarTap.V8.dll"
            );
        }
    }

    let manifest = tauri_build::AppManifest::new();
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("falha ao preparar os recursos e permissões do Tokibi Desktop");
}
