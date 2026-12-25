//! Execução de programas de linha de comando conhecidos, sem janela, com limite de tempo e de resposta.

use std::ffi::OsStr;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Impede a janela de console.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Resultado de um programa que terminou no prazo.
pub(crate) struct ToolOutput {
    pub ok: bool,
    pub stdout: Vec<u8>,
    /// Mensagem de erro em minúsculas, só para reconhecer a causa.
    pub stderr: String,
}

/// Executa `program` sem shell e espera até `timeout`. Bloqueia a thread que chama.
///
/// # Parâmetros
/// - `args`: argumentos já conferidos pelo chamador (entrada).
/// - `max`: maior resposta lida, em bytes; uma resposta maior é uma falha (entrada).
///
/// # Retorno
/// `None` quando o programa não inicia, passa do prazo ou responde demais.
pub(crate) fn run_tool(program: &Path, args: &[impl AsRef<OsStr>], timeout: Duration, max: u64) -> Option<ToolOutput> {
    let mut command = Command::new(program);
    command.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // O GitHub CLI não pode esperar uma resposta que ninguém veria.
    command.env("GH_PROMPT_DISABLED", "1").env("NO_COLOR", "1");
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let mut child = command.spawn().ok()?;
    // As duas saídas são lidas durante a espera, para o programa não travar com o canal cheio.
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out = std::thread::spawn(move || read_limited(stdout, max));
    let err = std::thread::spawn(move || read_limited(stderr, 16 * 1024));
    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if started.elapsed() < timeout => std::thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let stdout = out.join().ok()?;
    let stderr = String::from_utf8_lossy(&err.join().ok()?).to_lowercase();
    (stdout.len() as u64 <= max).then_some(ToolOutput { ok: status.success(), stdout, stderr })
}

/// Inicia `program` sem shell e sem janela, e devolve o processo para quem chama acompanhar.
/// `args` são fixos, escolhidos pelo chamador. `None` quando o programa não inicia.
pub(crate) fn start_tool(program: &Path, args: &[&str]) -> Option<std::process::Child> {
    let mut command = Command::new(program);
    command.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    command.env("GH_PROMPT_DISABLED", "1").env("NO_COLOR", "1");
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    command.spawn().ok()
}

/// Lê até `max` bytes e mais um, que denuncia uma resposta cortada. O resto é descartado.
fn read_limited(source: Option<impl Read>, max: u64) -> Vec<u8> {
    let mut buffer = Vec::new();
    if let Some(mut source) = source {
        let _ = source.by_ref().take(max + 1).read_to_end(&mut buffer);
        let _ = std::io::copy(&mut source, &mut std::io::sink());
    }
    buffer
}

/// Procura o programa nas pastas do `PATH`. Pastas de rede são ignoradas.
pub(crate) fn find_on_path(name: &str) -> Option<PathBuf> {
    let folders = std::env::var_os("PATH")?;
    std::env::split_paths(&folders)
        .filter(|folder| folder.is_absolute() && !folder.to_string_lossy().starts_with(r"\\"))
        .map(|folder| folder.join(name))
        .find(|file| file.is_file())
}
