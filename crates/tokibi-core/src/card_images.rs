//! Regras dos cartões Imagem e Porta-retrato, comuns ao Windows e à placa.

use tokibi_contracts::gadgets_hub::{GadgetsCardImageV1, GadgetsWidgetPlacementV1};

use crate::web_feeds::public_https_url;

/// Origem da imagem de um cartão.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CardImage {
    /// Endereço público. `minutes` igual a zero baixa a imagem uma só vez.
    Url { url: String, minutes: u64 },
    /// Pasta escolhida no PC, conhecida só pelo código.
    Folder { id: String, interval: u64, shuffle: bool },
    /// Câmera cadastrada no PC, conhecida só pelo código, e os segundos entre as imagens.
    Camera { id: String, seconds: u64 },
}

impl CardImage {
    /// Chave que liga o cartão à imagem recebida. Cartões iguais compartilham a mesma imagem.
    #[must_use]
    pub fn source(&self) -> String {
        match self {
            Self::Url { url, minutes } => format!("{url}|{minutes}"),
            Self::Folder { id, interval, shuffle } => format!("{id}|{interval}|{shuffle}"),
            Self::Camera { id, seconds } => format!("camera|{id}|{seconds}"),
        }
    }
}

/// Lê as opções do cartão.
///
/// # Retorno
/// `None` em outros tipos ou quando falta um endereço ou uma pasta válida.
#[must_use]
pub fn card_image(card: &GadgetsWidgetPlacementV1) -> Option<CardImage> {
    let text = |key: &str| card.options.get(key).map_or("", |value| value.trim());
    let number = |key: &str, fallback: u64| text(key).parse::<u64>().unwrap_or(fallback);
    match card.widget_type.as_str() {
        "image" => {
            public_https_url(text("url"))?;
            Some(CardImage::Url { url: text("url").to_owned(), minutes: number("minutes", 0).min(1_440) })
        }
        "photos" => {
            // O editor grava `Nome | código`.
            let id = text("folder").rsplit('|').next().unwrap_or("").trim();
            let valid = (8..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-');
            valid.then(|| CardImage::Folder {
                id: id.to_owned(),
                interval: number("interval", 30).clamp(5, 3_600),
                shuffle: !matches!(text("shuffle"), "false" | "0"),
            })
        }
        "camera" => crate::device_cards::chosen_camera(card).map(|(id, seconds)| CardImage::Camera { id, seconds }),
        _ => None,
    }
}

/// Imagem recebida para o cartão.
#[must_use]
pub fn image_for<'a>(card: &GadgetsWidgetPlacementV1, images: &'a [GadgetsCardImageV1]) -> Option<&'a GadgetsCardImageV1> {
    let source = card_image(card)?.source();
    images.iter().find(|image| image.source == source)
}

/// Número da imagem no pacote de capa da placa. Zero significa sem imagem.
#[must_use]
pub fn image_art_id(id: &str) -> u32 {
    u32::from_str_radix(id, 16).unwrap_or(0)
}

/// Aviso do cartão enquanto não há imagem.
#[must_use]
pub fn image_note(card: &GadgetsWidgetPlacementV1, image: Option<&GadgetsCardImageV1>) -> &'static str {
    match image.map(|image| image.status.as_str()) {
        None if card_image(card).is_none() && card.widget_type == "photos" => "Escolha a pasta nas opções",
        None if card_image(card).is_none() && card.widget_type == "camera" => "Escolha a câmera nas opções",
        None if card_image(card).is_none() => "Informe um endereço https",
        Some("folder_missing") => "Escolha a pasta de novo",
        Some("folder_empty") => "Nenhuma foto na pasta",
        Some("camera_missing") => "Escolha a câmera de novo",
        Some("camera_tool") => "Instale o ffmpeg no PC",
        Some("error") if card.widget_type == "camera" => "Câmera sem resposta",
        Some("error") => "Imagem indisponível",
        _ => "Buscando a imagem",
    }
}

/// Foto da vez, entre `total`. No modo aleatório, cada volta mostra todas as fotos sem repetir.
///
/// # Parâmetros
/// - `slot`: número da troca, contado desde 1970 (entrada).
#[must_use]
pub fn photo_index(total: usize, slot: u64, shuffle: bool) -> usize {
    if total < 2 {
        return 0;
    }
    let size = total as u64;
    let position = (slot % size) as usize;
    if !shuffle {
        return position;
    }
    let mut seed = (slot / size).wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ size;
    let mut order: Vec<usize> = (0..total).collect();
    for last in (1..total).rev() {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        order.swap(last, (seed % (last as u64 + 1)) as usize);
    }
    order[position]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(kind: &str, options: &[(&str, &str)]) -> GadgetsWidgetPlacementV1 {
        let mut card = crate::gadgets_hub::default_gadgets_config().pages[0].widgets[0].clone();
        card.widget_type = kind.to_owned();
        card.options = options.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        card
    }

    #[test]
    fn opcoes_invalidas_nao_geram_consulta() {
        for url in ["", "http://a.dev/x.png", "https://192.168.0.2/x.png", "file:///c:/x.png"] {
            assert_eq!(card_image(&card("image", &[("url", url)])), None);
        }
        for folder in ["", "Fotos", "Fotos | C:\\Users", "Fotos | ../../x"] {
            assert_eq!(card_image(&card("photos", &[("folder", folder)])), None);
        }
        assert_eq!(card_image(&card("clock", &[("url", "https://a.dev/x.png")])), None);
    }

    #[test]
    fn a_chave_segue_as_opcoes() {
        let image = card("image", &[("url", " https://a.dev/x.png "), ("minutes", "9999")]);
        assert_eq!(card_image(&image).unwrap().source(), "https://a.dev/x.png|1440");
        let photos = card("photos", &[("folder", "Férias | 0000abcd-0000000000000001"), ("interval", "1")]);
        assert_eq!(card_image(&photos).unwrap().source(), "0000abcd-0000000000000001|5|true");
        let ready = GadgetsCardImageV1 { source: "https://a.dev/x.png|1440".into(), id: "00000010".into(), status: "ready".into() };
        assert_eq!(image_for(&image, std::slice::from_ref(&ready)).map(|i| image_art_id(&i.id)), Some(16));
        assert_eq!(image_note(&photos, None), "Buscando a imagem");
        assert_eq!(image_note(&card("photos", &[]), None), "Escolha a pasta nas opções");
    }

    #[test]
    fn cada_volta_mostra_todas_as_fotos() {
        for shuffle in [false, true] {
            let mut seen: Vec<usize> = (7_000..7_007).map(|slot| photo_index(7, slot, shuffle)).collect();
            seen.sort_unstable();
            assert_eq!(seen, (0..7).collect::<Vec<_>>());
        }
        assert_eq!(photo_index(0, 5, true), 0);
    }
}
