//! Sons próprios da Mesa de efeitos sonoros.
//!
//! Um arquivo só toca depois de escolhido em uma janela do Windows. O caminho fica neste PC: o cartão, o celular e a
//! placa conhecem apenas o nome e um código.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use crate::card_images::{read_paths, register_path};
use crate::native_dialog::pick_paths;

/// Arquivos lembrados. O mais antigo sai quando o limite é passado.
const MAX_SOUNDS: usize = 256;
const MAX_FILE: u64 = 100 * 1024 * 1024;
/// Tamanho do nome sugerido, igual ao limite do editor.
const MAX_NAME: usize = 24;
const TYPES: [&str; 8] = ["mp3", "wav", "m4a", "aac", "wma", "flac", "ogg", "opus"];
/// Tempo para o Windows abrir o arquivo antes de o cartão avisar que ele não toca.
const OPENING: Duration = Duration::from_millis(2_500);

/// Som em andamento.
struct Playing {
    code: String,
    player: player::Player,
}

/// O som atual e o número do último pedido. Abrir um arquivo leva um instante, e um pedido mais novo vale mais.
struct Stage {
    turn: u64,
    sound: Option<Playing>,
}

static FILE: OnceLock<PathBuf> = OnceLock::new();
static STAGE: Mutex<Stage> = Mutex::new(Stage { turn: 0, sound: None });

fn stage() -> MutexGuard<'static, Stage> {
    STAGE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Define onde fica o cadastro dos sons escolhidos.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FILE.set(dir.join("sound-files-v1.json"));
}

/// Aceita um arquivo de som comum, pelo tipo e pelo tamanho.
fn usable(path: &Path) -> bool {
    let known = path.extension().and_then(|kind| kind.to_str()).is_some_and(|kind| TYPES.contains(&kind.to_ascii_lowercase().as_str()));
    known && std::fs::metadata(path).is_ok_and(|meta| meta.is_file() && meta.len() <= MAX_FILE)
}

/// Nome sugerido para um arquivo, sem a extensão e sem o separador das opções.
fn sound_name(path: &Path) -> String {
    let name = path.file_stem().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
    let clean: String = name.chars().map(|c| if c == '|' || c.is_control() { ' ' } else { c }).collect();
    let short: String = clean.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(MAX_NAME).collect();
    if short.trim().is_empty() { "Som".to_owned() } else { short.trim().to_owned() }
}

/// Abre a janela de arquivos do Windows e guarda os sons escolhidos.
///
/// # Parâmetros
/// - `owner`: identificador da janela do Tokibi, que fica bloqueada durante a escolha (entrada).
/// - `new_id`: gera o código de cada arquivo ainda não escolhido antes (entrada).
///
/// # Retorno
/// `Nome | file:código` de cada som, no formato da opção do cartão. Lista vazia se a pessoa cancelou.
pub(crate) fn pick_sounds(owner: isize, new_id: impl Fn() -> String) -> Result<Vec<String>, &'static str> {
    let file = FILE.get().ok_or("sound_storage_missing")?;
    let chosen = pick_paths(owner, false, true)?;
    let sounds: Vec<&PathBuf> = chosen.iter().filter(|path| usable(path)).collect();
    if sounds.is_empty() && !chosen.is_empty() {
        return Err("sound_type");
    }
    // Os que não são som ficam de fora, sem desfazer a escolha dos demais.
    sounds.into_iter().map(|path| Ok(format!("{} | file:{}", sound_name(path), register_path(file, path, new_id(), MAX_SOUNDS)?))).collect()
}

/// Endereço `file:` de um caminho do Windows, com os caracteres especiais protegidos.
fn file_uri(path: &str) -> String {
    let path = path.replace('\\', "/");
    // Uma pasta de rede (`//servidor/pasta`) já traz as barras do endereço.
    let mut out = if path.starts_with("//") { "file:".to_owned() } else { "file:///".to_owned() };
    for byte in path.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'/' | b':' | b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// Endereço do som de código `code`, se ele foi escolhido neste PC e ainda existe.
fn sound_uri(code: &str) -> Result<String, &'static str> {
    let file = FILE.get().ok_or("sound_missing")?;
    let path = read_paths(file).into_iter().find(|(known, _)| known == code).map(|(_, path)| path).ok_or("sound_missing")?;
    if usable(Path::new(&path)) { Ok(file_uri(&path)) } else { Err("sound_missing") }
}

/// Para o som atual e reserva a vez do próximo.
///
/// # Retorno
/// `None` quando o som em andamento era o mesmo, e o pedido só o para.
fn take_turn(code: &str) -> Option<u64> {
    let mut stage = stage();
    let again = stage.sound.take().is_some_and(|sound| sound.code == code && sound.player.sounding());
    stage.turn += 1;
    (!again).then_some(stage.turn)
}

/// Abre o som e o guarda, se nenhum pedido mais novo chegou.
fn open(code: String, uri: &str, turn: u64) -> bool {
    let Some(player) = player::Player::open(uri) else {
        return false;
    };
    let mut stage = stage();
    if stage.turn == turn {
        stage.sound = Some(Playing { code, player });
    }
    true
}

/// Toca o som de código `code` sem esperar o Windows abrir o arquivo. O mesmo som, ainda tocando, para.
pub(crate) fn play_sound(code: &str) -> Result<&'static str, &'static str> {
    let uri = sound_uri(code)?;
    let Some(turn) = take_turn(code) else {
        return Ok("Som parado");
    };
    let code = code.to_owned();
    let started = std::thread::Builder::new().name("tokibi-sound".to_owned()).spawn(move || open(code, &uri, turn));
    started.map(|_| "Som tocando").map_err(|_| "sound_failed")
}

/// Toca o som no editor e espera ele começar, para avisar quando o Windows não abre o arquivo.
///
/// # Retorno
/// `false` quando o som já tocava e parou.
pub(crate) fn test_sound(code: &str) -> Result<bool, &'static str> {
    let uri = sound_uri(code)?;
    let Some(turn) = take_turn(code) else {
        return Ok(false);
    };
    if !open(code.to_owned(), &uri, turn) {
        return Err("sound_failed");
    }
    let since = Instant::now();
    while since.elapsed() < OPENING {
        {
            let stage = stage();
            // Outro pedido tomou a vez: o resultado deste não importa mais.
            if stage.turn != turn || stage.sound.as_ref().is_some_and(|sound| sound.player.started()) {
                return Ok(true);
            }
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    stage().sound = None;
    Err("sound_failed")
}

#[cfg(windows)]
mod player {
    use windows::Foundation::Uri;
    use windows::Media::Core::MediaSource;
    use windows::Media::Playback::{MediaPlaybackState, MediaPlayer, MediaPlayerAudioCategory};
    use windows::core::HSTRING;

    /// Reprodutor do Windows, sem aparecer nos controles de mídia do sistema.
    pub(super) struct Player(MediaPlayer);

    impl Player {
        pub(super) fn open(uri: &str) -> Option<Self> {
            let open = || -> windows::core::Result<Self> {
                let source = MediaSource::CreateFromUri(&Uri::CreateUri(&HSTRING::from(uri))?)?;
                let player = Self(MediaPlayer::new()?);
                // Sem isto, um efeito curto tomaria o lugar da música nos cartões de mídia.
                player.0.CommandManager()?.SetIsEnabled(false)?;
                let _ = player.0.SetAudioCategory(MediaPlayerAudioCategory::SoundEffects);
                player.0.SetSource(&source)?;
                player.0.Play()?;
                Ok(player)
            };
            open().ok()
        }

        fn state(&self) -> Option<MediaPlaybackState> {
            self.0.PlaybackSession().and_then(|session| session.PlaybackState()).ok()
        }

        /// Diz se o som começou. Um som muito curto já pode ter terminado, e o Windows o mostra como pausado.
        pub(super) fn started(&self) -> bool {
            matches!(self.state(), Some(MediaPlaybackState::Playing | MediaPlaybackState::Paused))
        }

        pub(super) fn sounding(&self) -> bool {
            matches!(self.state(), Some(MediaPlaybackState::Playing | MediaPlaybackState::Opening | MediaPlaybackState::Buffering))
        }
    }

    impl Drop for Player {
        fn drop(&mut self) {
            let _ = self.0.Pause();
            let _ = self.0.Close();
        }
    }
}

/// Fora do Windows, usado só nos testes: um arquivo `ruim` nunca toca.
#[cfg(not(windows))]
mod player {
    pub(super) struct Player(bool);

    impl Player {
        pub(super) fn open(uri: &str) -> Option<Self> {
            Some(Self(!uri.contains("ruim")))
        }

        pub(super) fn started(&self) -> bool {
            self.0
        }

        pub(super) fn sounding(&self) -> bool {
            self.0
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_fit_the_option_line() {
        assert_eq!(sound_name(Path::new("/s/Vinheta | abertura.mp3")), "Vinheta abertura");
        assert_eq!(sound_name(Path::new("/s/um nome bem comprido que passa do limite.wav")).chars().count(), 24);
        assert_eq!(sound_name(Path::new("/s/ .wav")), "Som");
    }

    #[test]
    fn addresses_survive_spaces_and_accents() {
        assert_eq!(file_uri(r"C:\Meus sons\Vitória #1%.mp3"), "file:///C:/Meus%20sons/Vit%C3%B3ria%20%231%25.mp3");
        assert_eq!(file_uri(r"\\casa\sons\a.wav"), "file://casa/sons/a.wav");
    }

    #[test]
    fn only_registered_sounds_play_and_a_second_tap_stops() {
        let dir = std::env::temp_dir().join(format!("tokibi-sounds-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        set_storage_dir(&dir);
        let file = FILE.get().unwrap();
        let (good, bad, text) = (dir.join("bom.mp3"), dir.join("ruim.MP3"), dir.join("nota.txt"));
        for path in [&good, &bad, &text] {
            std::fs::write(path, b"x").unwrap();
        }
        assert!(usable(&good) && usable(&bad) && !usable(&text) && !usable(&dir));
        register_path(file, &good, "g1".to_owned(), MAX_SOUNDS).unwrap();
        register_path(file, &bad, "r1".to_owned(), MAX_SOUNDS).unwrap();
        assert_eq!(register_path(file, &good, "g2".to_owned(), MAX_SOUNDS).unwrap(), "g1");
        assert_eq!(play_sound("nada"), Err("sound_missing"));
        assert_eq!([test_sound("g1"), test_sound("g1"), test_sound("g1")], [Ok(true), Ok(false), Ok(true)]);
        assert_eq!(play_sound("g1"), Ok("Som parado"));
        assert_eq!(play_sound("g1"), Ok("Som tocando"));
        assert_eq!(test_sound("r1"), Err("sound_failed"));
        // Um pedido mais novo vale mais que o arquivo que ainda abria.
        let late = take_turn("g1").unwrap();
        take_turn("r1").unwrap();
        assert!(open("g1".to_owned(), "file:///bom.mp3", late) && stage().sound.is_none());
        std::fs::remove_file(&good).unwrap();
        assert_eq!(play_sound("g1"), Err("sound_missing"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
