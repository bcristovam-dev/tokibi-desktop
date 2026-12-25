//! Imagens dos cartões Imagem, Porta-retrato e Câmera.
//!
//! Regras de segurança:
//! - uma pasta só é lida depois de escolhida em uma janela do Windows, e as telas recebem apenas um código;
//! - um endereço precisa ser `https` público, e a imagem é baixada pelo PC;
//! - toda imagem é decodificada e gravada de novo como JPEG, o que descarta metadados como a localização;
//! - o estado do Hub leva só o identificador. Os bytes saem por uma rota autenticada.

use std::collections::HashMap;
use std::fs;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use tokibi_contracts::gadgets_hub::{GadgetsCardImageV1, GadgetsPersistedConfigV1};
use tokibi_core::card_images::{CardImage, card_image, photo_index};
use tokibi_core::esp32_rgb565::crc32_ieee;
use tokibi_core::web_feeds::public_https_url;

#[cfg(windows)]
use crate::native_dialog::ComGuard;
use crate::native_dialog::pick_path;
use crate::panel_widgets::saved_cards;
use crate::weather_engine::https_get_public;

/// Imagens diferentes atendidas ao mesmo tempo.
const MAX_IMAGES: usize = 12;
const MAX_FOLDERS: usize = 64;
const MAX_PHOTOS: usize = 5_000;
/// Subpastas lidas abaixo da pasta escolhida.
const MAX_DEPTH: u8 = 3;
const MAX_DOWNLOAD: usize = 8 * 1024 * 1024;
const MAX_FILE: u64 = 40 * 1024 * 1024;
/// Maior JPEG entregue. O app Android aceita respostas de até 1 MiB, e o base64 cresce um terço.
#[cfg(windows)]
const MAX_JPEG: usize = 560 * 1024;
const RESCAN: Duration = Duration::from_secs(300);
/// Fotos seguidas que podem falhar antes de o cartão mostrar um aviso.
const PHOTO_ATTEMPTS: usize = 5;

/// Uma imagem pronta e seu identificador.
#[derive(Clone)]
struct Picture {
    id: String,
    jpeg: Vec<u8>,
}

/// Situação de uma origem de imagem.
#[derive(Default)]
struct Entry {
    current: Option<Picture>,
    /// Imagem anterior, mantida para uma tela que ainda não recebeu a troca.
    previous: Option<Picture>,
    at: Option<Instant>,
    loading: bool,
    error: Option<&'static str>,
    slot: u64,
    photos: Vec<PathBuf>,
    scanned: Option<Instant>,
}

impl Entry {
    /// Indica se é hora de buscar a imagem de novo.
    fn due(&self, image: &CardImage, slot: u64) -> bool {
        let Some(at) = self.at else {
            return !self.loading;
        };
        let age = at.elapsed();
        !self.loading
            && match (self.error, image) {
                (Some(_), CardImage::Url { .. }) => age >= Duration::from_secs(300),
                (Some(_), CardImage::Camera { .. }) => age >= Duration::from_secs(15),
                (None, CardImage::Camera { seconds, .. }) => age >= Duration::from_secs(*seconds),
                (Some(_), CardImage::Folder { .. }) => age >= Duration::from_secs(60),
                (None, CardImage::Url { minutes, .. }) => *minutes > 0 && age >= Duration::from_secs(60 * minutes),
                // Uma foto sozinha só é relida quando a pasta é conferida de novo.
                (None, CardImage::Folder { .. }) => slot != self.slot && (self.photos.len() > 1 || age >= RESCAN),
            }
    }
}

static STORE: Mutex<Option<HashMap<String, Entry>>> = Mutex::new(None);
static FOLDERS_FILE: OnceLock<PathBuf> = OnceLock::new();
/// Evita que duas escolhas simultâneas gravem o cadastro ao mesmo tempo.
static FOLDERS_LOCK: Mutex<()> = Mutex::new(());

fn store() -> MutexGuard<'static, Option<HashMap<String, Entry>>> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Define onde fica o cadastro das pastas autorizadas.
pub(crate) fn set_storage_dir(dir: &Path) {
    let _ = FOLDERS_FILE.set(dir.join("photo-folders-v1.json"));
}

/// Caminhos autorizados em um cadastro, do mais antigo ao mais novo, como `(código, caminho)`.
pub(crate) fn read_paths(file: &Path) -> Vec<(String, String)> {
    fs::read(file).ok().and_then(|raw| serde_json::from_slice(&raw).ok()).unwrap_or_default()
}

/// Autoriza uma pasta ou um arquivo e devolve seu código. Um caminho já autorizado mantém o código.
///
/// # Parâmetros
/// - `file`: cadastro onde o caminho é guardado (entrada).
/// - `path`: caminho escolhido pela pessoa em uma janela do Windows (entrada).
/// - `new_id`: código usado se o caminho é novo (entrada).
/// - `max`: caminhos lembrados; o mais antigo sai ao passar disso (entrada).
pub(crate) fn register_path(file: &Path, path: &Path, new_id: String, max: usize) -> Result<String, &'static str> {
    let _guard = FOLDERS_LOCK.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let path = path.to_str().ok_or("photo_folder_name_invalid")?.to_owned();
    let mut folders = read_paths(file);
    if let Some((id, _)) = folders.iter().find(|(_, known)| *known == path) {
        return Ok(id.clone());
    }
    if folders.len() >= max {
        folders.remove(0);
    }
    folders.push((new_id.clone(), path));
    let raw = serde_json::to_vec(&folders).map_err(|_| "photo_folder_save_failed")?;
    let temp = file.with_extension("json.tmp");
    let write = || -> std::io::Result<()> {
        let mut out = fs::File::create(&temp)?;
        out.write_all(&raw)?;
        out.sync_all()?;
        fs::rename(&temp, file)
    };
    write().map_err(|_| "photo_folder_save_failed")?;
    Ok(new_id)
}

/// Abre a janela de pastas do Windows e autoriza a escolhida.
///
/// # Parâmetros
/// - `owner`: identificador da janela do Tokibi, que fica bloqueada durante a escolha (entrada).
/// - `new_id`: código usado se a pasta ainda não foi autorizada (entrada).
///
/// # Retorno
/// `Nome | código`, no formato da opção do cartão, ou `None` se a pessoa cancelou.
pub(crate) fn pick_folder(owner: isize, new_id: String) -> Result<Option<String>, &'static str> {
    let file = FOLDERS_FILE.get().ok_or("photo_folder_storage_missing")?;
    let Some(path) = pick_path(owner, true)? else {
        return Ok(None);
    };
    let id = register_path(file, &path, new_id, MAX_FOLDERS)?;
    let name = path.file_name().map_or_else(|| path.display().to_string(), |name| name.to_string_lossy().into_owned());
    Ok(Some(format!("{} | {id}", name.replace('|', " "))))
}

/// Converte uma imagem pequena, como um retrato, nas mesmas regras das demais.
pub(crate) fn small_jpeg(raw: &[u8]) -> Option<Vec<u8>> {
    encode_jpeg(raw)
}

/// Imagens que os cartões salvos precisam, sem repetir.
pub(crate) fn image_needs(config: &GadgetsPersistedConfigV1) -> Vec<CardImage> {
    let mut needs = Vec::new();
    for card in saved_cards(config) {
        if let Some(image) = card_image(&card) {
            if needs.len() < MAX_IMAGES && !needs.contains(&image) {
                needs.push(image);
            }
        }
    }
    needs
}

/// Número da troca atual de um porta-retrato.
fn current_slot(image: &CardImage) -> u64 {
    let CardImage::Folder { interval, .. } = image else {
        return 0;
    };
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |now| now.as_secs()) / interval
}

/// Devolve as imagens já prontas e busca em segundo plano as que venceram.
///
/// # Parâmetros
/// - `needs`: imagens dos cartões salvos (entrada).
/// - `on_loaded`: chamado quando uma imagem ou seu estado muda (entrada).
pub(crate) fn card_images(needs: &[CardImage], on_loaded: impl Fn() + Clone + Send + 'static) -> Vec<GadgetsCardImageV1> {
    let mut out = Vec::new();
    let mut guard = store();
    let map = guard.get_or_insert_with(HashMap::new);
    let sources: Vec<String> = needs.iter().map(CardImage::source).collect();
    // Um cartão removido também apaga a imagem da memória.
    map.retain(|source, _| sources.contains(source));
    for (image, source) in needs.iter().zip(sources) {
        let entry = map.entry(source.clone()).or_default();
        let slot = current_slot(image);
        if entry.due(image, slot) {
            entry.loading = true;
            entry.slot = slot;
            let photos = entry.scanned.filter(|at| at.elapsed() < RESCAN).map(|_| entry.photos.clone());
            let (image, key, loaded) = (image.clone(), source.clone(), on_loaded.clone());
            let started = std::thread::Builder::new().name("tokibi-card-image".to_owned()).spawn(move || {
                let mut round = Round { photos, scanned: false };
                let result = fetch(&image, slot, &mut round);
                if finish(&key, result, round) {
                    loaded();
                }
            });
            if started.is_err() {
                entry.loading = false;
                entry.at = Some(Instant::now());
                entry.error = Some("error");
            }
        }
        out.push(GadgetsCardImageV1 {
            source,
            id: entry.current.as_ref().map(|picture| picture.id.clone()).unwrap_or_default(),
            status: entry.error.unwrap_or(if entry.current.is_some() { "ready" } else { "loading" }).to_owned(),
        });
    }
    out
}

/// Lista de fotos usada em uma busca.
struct Round {
    photos: Option<Vec<PathBuf>>,
    /// A lista foi lida da pasta nesta busca.
    scanned: bool,
}

/// Guarda o resultado. Uma falha mantém a imagem anterior.
///
/// # Retorno
/// `true` quando a imagem ou o estado mudou.
fn finish(source: &str, result: Result<Picture, &'static str>, round: Round) -> bool {
    let mut guard = store();
    let Some(entry) = guard.as_mut().and_then(|map| map.get_mut(source)) else {
        return false;
    };
    entry.loading = false;
    entry.at = Some(Instant::now());
    entry.photos = round.photos.unwrap_or_default();
    if round.scanned {
        entry.scanned = entry.at;
    }
    let before = entry.error;
    let same = match result {
        Ok(picture) => {
            entry.error = None;
            let same = entry.current.as_ref().is_some_and(|current| current.id == picture.id);
            if !same {
                entry.previous = entry.current.replace(picture);
            }
            same
        }
        Err(code) => {
            entry.error = Some(code);
            // A próxima tentativa confere a pasta de novo.
            entry.scanned = None;
            if code.starts_with("folder_") || code == "camera_missing" {
                // Sem acesso à pasta, a foto antiga também sai das telas.
                entry.current = None;
                entry.previous = None;
            }
            true
        }
    };
    !same || before != entry.error
}

/// Busca e converte uma imagem. Bloqueia a thread que chama.
fn fetch(image: &CardImage, slot: u64, round: &mut Round) -> Result<Picture, &'static str> {
    match image {
        CardImage::Url { url, .. } => {
            let (host, path) = public_https_url(url).ok_or("error")?;
            let raw = https_get_public(&host, &path, MAX_DOWNLOAD).map_err(|_| "error")?;
            encode_jpeg(&raw).map(picture).ok_or("error")
        }
        CardImage::Camera { id, .. } => encode_jpeg(&crate::cameras::camera_frame(id)?).map(picture).ok_or("error"),
        CardImage::Folder { id, shuffle, .. } => {
            if round.photos.is_none() {
                let folders = FOLDERS_FILE.get().map(|file| read_paths(file)).unwrap_or_default();
                let (_, path) = folders.into_iter().find(|(known, _)| known == id).ok_or("folder_missing")?;
                round.photos = Some(list_photos(Path::new(&path)).ok_or("folder_missing")?);
                round.scanned = true;
            }
            let photos = round.photos.as_deref().unwrap_or_default();
            if photos.is_empty() {
                return Err("folder_empty");
            }
            let first = photo_index(photos.len(), slot, *shuffle);
            // Uma foto apagada ou corrompida cede a vez para a seguinte.
            (0..photos.len().min(PHOTO_ATTEMPTS))
                .find_map(|step| read_photo(&photos[(first + step) % photos.len()]))
                .ok_or("error")
        }
    }
}

/// Lê uma foto do disco, se ela ainda existir e couber no limite.
fn read_photo(path: &Path) -> Option<Picture> {
    let info = fs::symlink_metadata(path).ok()?;
    if !info.is_file() || info.len() > MAX_FILE {
        return None;
    }
    encode_jpeg(&fs::read(path).ok()?).map(picture)
}

/// Lista as fotos da pasta e de suas subpastas, sem seguir atalhos do sistema de arquivos.
///
/// # Retorno
/// `None` quando a pasta não pode ser aberta.
fn list_photos(root: &Path) -> Option<Vec<PathBuf>> {
    const KINDS: [&str; 8] = ["jpg", "jpeg", "png", "webp", "bmp", "gif", "heic", "tif"];
    let mut photos = Vec::new();
    let mut pending = vec![(fs::read_dir(root).ok()?, 0_u8)];
    while let Some((entries, depth)) = pending.pop() {
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() && depth < MAX_DEPTH {
                if let Ok(inner) = fs::read_dir(&path) {
                    pending.push((inner, depth + 1));
                }
            } else if kind.is_file() {
                let name = path.extension().and_then(|name| name.to_str()).unwrap_or("").to_ascii_lowercase();
                if KINDS.contains(&name.as_str()) {
                    photos.push(path);
                }
            }
            if photos.len() >= MAX_PHOTOS {
                pending.clear();
                break;
            }
        }
    }
    photos.sort();
    Some(photos)
}

fn picture(jpeg: Vec<u8>) -> Picture {
    // Zero significa "sem imagem" na placa.
    Picture { id: format!("{:08x}", crc32_ieee(&jpeg).max(1)), jpeg }
}

/// Bytes JPEG de uma imagem em uso, ou da que acabou de ser trocada.
pub(crate) fn image_bytes(id: &str) -> Option<Vec<u8>> {
    let guard = store();
    let mut pictures = guard.iter().flat_map(HashMap::values).flat_map(|entry| entry.current.iter().chain(&entry.previous));
    pictures.find(|picture| picture.id == id).map(|picture| picture.jpeg.clone())
}

/// Imagem `id` em data URL, para as telas.
pub(crate) fn image_data_url(id: &str) -> Option<String> {
    image_bytes(id).or_else(|| crate::steam_friends::avatar_jpeg(id)).map(|jpeg| format!("data:image/jpeg;base64,{}", STANDARD.encode(jpeg)))
}

/// Decodifica qualquer formato aceito pelo Windows, aplica a rotação da câmera e grava um JPEG reduzido.
#[cfg(windows)]
fn encode_jpeg(raw: &[u8]) -> Option<Vec<u8>> {
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Storage::Streams::{DataWriter, IRandomAccessStream, InMemoryRandomAccessStream};
    use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};
    use windows::core::Interface as _;

    /// Maior imagem aceita, para um arquivo pequeno não ocupar toda a memória ao ser aberto.
    const MAX_PIXELS: u64 = 120_000_000;

    // SAFETY: inicialização padrão do COM; o `ComGuard` só desfaz quando esta chamada teve sucesso.
    let _com = ComGuard(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok());
    let memory = InMemoryRandomAccessStream::new().ok()?;
    let writer = DataWriter::CreateDataWriter(&memory).ok()?;
    writer.WriteBytes(raw).ok()?;
    writer.StoreAsync().ok()?.join().ok()?;
    memory.Seek(0).ok()?;
    let stream: IRandomAccessStream = memory.cast().ok()?;
    let decoder = BitmapDecoder::CreateAsync(&stream).ok()?.join().ok()?;
    let (width, height) = (decoder.PixelWidth().ok()?.max(1), decoder.PixelHeight().ok()?.max(1));
    if u64::from(width) * u64::from(height) > MAX_PIXELS {
        return None;
    }
    // Uma foto muito detalhada tenta de novo em um tamanho menor até caber no limite.
    [1_280_u32, 960, 640]
        .into_iter()
        .find_map(|edge| write_jpeg(&decoder, width, height, edge).filter(|jpeg| jpeg.len() <= MAX_JPEG))
}

/// Grava a imagem aberta em JPEG, com o maior lado limitado a `edge` pixels.
#[cfg(windows)]
fn write_jpeg(decoder: &windows::Graphics::Imaging::BitmapDecoder, width: u32, height: u32, edge: u32) -> Option<Vec<u8>> {
    use windows::Graphics::Imaging::{
        BitmapAlphaMode, BitmapEncoder, BitmapInterpolationMode, BitmapPixelFormat, BitmapTransform, ColorManagementMode,
        ExifOrientationMode,
    };
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};

    let transform = BitmapTransform::new().ok()?;
    let longest = width.max(height);
    if longest > edge {
        let scaled = |side: u32| ((u64::from(side) * u64::from(edge) / u64::from(longest)) as u32).max(1);
        transform.SetScaledWidth(scaled(width)).ok()?;
        transform.SetScaledHeight(scaled(height)).ok()?;
        transform.SetInterpolationMode(BitmapInterpolationMode::Fant).ok()?;
    }
    let bitmap = decoder
        .GetSoftwareBitmapTransformedAsync(
            BitmapPixelFormat::Bgra8,
            BitmapAlphaMode::Premultiplied,
            &transform,
            ExifOrientationMode::RespectExifOrientation,
            ColorManagementMode::ColorManageToSRgb,
        )
        .ok()?
        .join()
        .ok()?;
    let out = InMemoryRandomAccessStream::new().ok()?;
    let encoder = BitmapEncoder::CreateAsync(BitmapEncoder::JpegEncoderId().ok()?, &out).ok()?.join().ok()?;
    encoder.SetSoftwareBitmap(&bitmap).ok()?;
    encoder.FlushAsync().ok()?.join().ok()?;
    let size = u32::try_from(out.Size().ok()?).ok().filter(|size| *size > 0)?;
    let reader = DataReader::CreateDataReader(&out.GetInputStreamAt(0).ok()?).ok()?;
    reader.LoadAsync(size).ok()?.join().ok()?;
    let mut jpeg = vec![0_u8; size as usize];
    reader.ReadBytes(&mut jpeg).ok()?;
    Some(jpeg)
}

/// Fora do Windows não há decodificador. Os testes usam os próprios bytes.
#[cfg(not(windows))]
fn encode_jpeg(raw: &[u8]) -> Option<Vec<u8>> {
    (raw.starts_with(b"foto") && raw.len() <= MAX_FILE as usize).then(|| raw.to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Pasta temporária exclusiva do teste `name`.
    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tokibi-fotos-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("viagem")).unwrap();
        dir
    }

    #[test]
    fn a_pasta_autorizada_guarda_o_codigo() {
        let dir = temp("cadastro");
        let file = dir.join("pastas.json");
        assert_eq!(register_path(&file, &dir, "id-1".into(), 9), Ok("id-1".into()));
        assert_eq!(register_path(&file, &dir, "id-2".into(), 9), Ok("id-1".into()));
        assert_eq!(register_path(&file, &dir.join("viagem"), "id-3".into(), 9), Ok("id-3".into()));
        assert_eq!(read_paths(&file).len(), 2);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn so_fotos_entram_na_lista() {
        let dir = temp("lista");
        for name in ["b.JPG", "a.png", "nota.txt", "viagem/c.webp"] {
            fs::write(dir.join(name), b"foto").unwrap();
        }
        let names: Vec<_> = list_photos(&dir).unwrap().iter().map(|p| p.file_name().unwrap().to_owned()).collect();
        assert_eq!(names, ["a.png", "b.JPG", "c.webp"]);
        assert!(list_photos(&dir.join("sumiu")).is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_imagem_so_e_buscada_quando_vence() {
        let once = CardImage::Url { url: "https://a.dev/x.png".into(), minutes: 0 };
        let folder = CardImage::Folder { id: "0000abcd".into(), interval: 5, shuffle: false };
        let mut entry = Entry::default();
        assert!(entry.due(&once, 0));
        entry.at = Some(Instant::now());
        assert!(!entry.due(&once, 0));
        entry.photos = vec![PathBuf::from("a"), PathBuf::from("b")];
        assert!(entry.due(&folder, 1));
        entry.photos.pop();
        assert!(!entry.due(&folder, 1));
        entry.error = Some("folder_empty");
        assert!(!entry.due(&folder, 1));
    }
}
