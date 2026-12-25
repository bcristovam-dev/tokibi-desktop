//! Rádio da internet tocada pelo reprodutor do Windows, na saída de som deste PC.
//!
//! A estação vem do cartão salvo: a tela envia só a posição na lista. O som para quando o cartão deixa de existir.

use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use tokibi_contracts::gadgets_hub::{GadgetsPersistedConfigV1, GadgetsRadioStateV1, GadgetsWidgetPlacementV1};
use tokibi_core::music_cards::radio_stations;

use crate::panel_widgets::saved_cards;

/// Tempo para uma estação começar a tocar.
const OPENING: Duration = Duration::from_secs(15);

/// Estação escolhida e o reprodutor dela.
struct Playing {
    station: String,
    name: String,
    since: Instant,
    /// Já tocou alguma vez. Depois disso, ficar sem som é uma queda da estação.
    heard: bool,
    player: player::Player,
}

struct Store {
    now: Option<Playing>,
    volume: u8,
}

static STORE: Mutex<Store> = Mutex::new(Store { now: None, volume: 70 });

fn store() -> MutexGuard<'static, Store> {
    STORE.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Cartões de rádio salvos.
pub(crate) fn radio_needs(config: &GadgetsPersistedConfigV1) -> Vec<String> {
    saved_cards(config).filter(|card| card.widget_type == "radio").map(|card| card.id.clone()).collect()
}

/// Situação da rádio. Sem o cartão que a iniciou, ela para.
pub(crate) fn radio_state(cards: &[String]) -> GadgetsRadioStateV1 {
    if cards.is_empty() && store().now.is_none() {
        return GadgetsRadioStateV1::default();
    }
    let mut store = store();
    if store.now.as_ref().is_some_and(|now| !now.station.rsplit_once(':').is_some_and(|(card, _)| cards.iter().any(|known| known == card))) {
        store.now = None;
    }
    let volume = store.volume;
    let Some(now) = store.now.as_mut() else {
        return GadgetsRadioStateV1 { volume, ..GadgetsRadioStateV1::default() };
    };
    let status = match now.player.status() {
        player::Status::Playing => {
            now.heard = true;
            "playing"
        }
        player::Status::Waiting if now.since.elapsed() < OPENING || now.heard => "loading",
        _ => "error",
    };
    GadgetsRadioStateV1 { station: now.station.clone(), name: now.name.clone(), status: status.to_owned(), volume }
}

/// Toca a estação da posição `target`, já conferida com o cartão salvo.
///
/// # Parâmetros
/// - `on_change`: chamado enquanto a estação abre, para as telas saírem de "Conectando" (entrada).
pub(crate) fn play_radio(card: &GadgetsWidgetPlacementV1, target: &str, on_change: impl Fn() + Send + 'static) -> Result<&'static str, &'static str> {
    let at = target.parse::<usize>().map_err(|_| "music_item_missing")?;
    let (_, name, url) = radio_stations(card).into_iter().find(|(known, ..)| *known == at).ok_or("music_item_missing")?;
    let mut store = store();
    // A estação anterior para antes de a nova abrir, para as duas não tocarem juntas.
    store.now = None;
    let player = player::Player::open(&name, &url, store.volume)?;
    store.now = Some(Playing { station: format!("{}:{at}", card.id), name, since: Instant::now(), heard: false, player });
    drop(store);
    let _ = std::thread::Builder::new().name("tokibi-radio".to_owned()).spawn(move || {
        for wait in [700, 1_500, 3_000, 5_000, 6_000] {
            std::thread::sleep(Duration::from_millis(wait));
            on_change();
        }
    });
    Ok("Rádio ligada")
}

pub(crate) fn stop_radio() -> Result<&'static str, &'static str> {
    store().now = None;
    Ok("Rádio desligada")
}

pub(crate) fn set_radio_volume(percent: u8) -> Result<&'static str, &'static str> {
    let mut store = store();
    store.volume = percent.min(100);
    if let Some(now) = &store.now {
        now.player.set_volume(store.volume);
    }
    Ok("Volume da rádio ajustado")
}

#[cfg(windows)]
mod player {
    use windows::Foundation::Uri;
    use windows::Media::Core::MediaSource;
    use windows::Media::MediaPlaybackType;
    use windows::Media::Playback::{MediaPlaybackItem, MediaPlaybackState, MediaPlayer};
    use windows::core::HSTRING;

    pub(super) enum Status {
        Playing,
        Waiting,
        Stopped,
    }

    /// Reprodutor do Windows. Ele aparece nos controles de mídia do sistema com o nome da estação.
    pub(super) struct Player(MediaPlayer);

    impl Player {
        pub(super) fn open(name: &str, url: &str, volume: u8) -> Result<Self, &'static str> {
            let open = || -> windows::core::Result<MediaPlayer> {
                let source = MediaSource::CreateFromUri(&Uri::CreateUri(&HSTRING::from(url))?)?;
                let item = MediaPlaybackItem::Create(&source)?;
                let display = item.GetDisplayProperties()?;
                display.SetType(MediaPlaybackType::Music)?;
                let music = display.MusicProperties()?;
                music.SetTitle(&HSTRING::from(name))?;
                music.SetArtist(&HSTRING::from("Rádio"))?;
                item.ApplyDisplayProperties(&display)?;
                let player = MediaPlayer::new()?;
                player.SetVolume(f64::from(volume) / 100.0)?;
                player.SetSource(&item)?;
                player.Play()?;
                Ok(player)
            };
            open().map(Self).map_err(|_| "radio_failed")
        }

        pub(super) fn status(&self) -> Status {
            match self.0.PlaybackSession().and_then(|session| session.PlaybackState()) {
                Ok(MediaPlaybackState::Playing) => Status::Playing,
                // O Windows volta a "nenhum" quando não consegue abrir a estação; o prazo do chamador decide.
                Ok(MediaPlaybackState::Opening | MediaPlaybackState::Buffering | MediaPlaybackState::None) => Status::Waiting,
                _ => Status::Stopped,
            }
        }

        pub(super) fn set_volume(&self, percent: u8) {
            let _ = self.0.SetVolume(f64::from(percent) / 100.0);
        }
    }

    impl Drop for Player {
        fn drop(&mut self) {
            let _ = self.0.Pause();
            let _ = self.0.Close();
        }
    }
}

/// Fora do Windows, usado só nos testes: a estação `mudo` nunca toca.
#[cfg(not(windows))]
mod player {
    pub(super) enum Status {
        Playing,
        #[allow(dead_code)]
        Waiting,
        Stopped,
    }

    pub(super) struct Player(bool);

    impl Player {
        pub(super) fn open(_name: &str, url: &str, _volume: u8) -> Result<Self, &'static str> {
            Ok(Self(!url.contains("mudo")))
        }

        pub(super) fn status(&self) -> Status {
            if self.0 { Status::Playing } else { Status::Stopped }
        }

        pub(super) fn set_volume(&self, _percent: u8) {}
    }
}
