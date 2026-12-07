//! Contratos versionados da Companion TOKIBI compartilhados entre Core, Shell Tauri e UI.

use serde::{Deserialize, Serialize};

/// Identificador estável do contrato de apresentação da Companion e patrulha na barra de tarefas.
pub const COMPANION_CONTRACT_ID: &str = "tokibi.companion";
/// Versão do esquema atualmente publicado pelo adaptador Windows.
pub const COMPANION_SCHEMA_VERSION: u16 = 1;

fn default_character_id() -> String {
    "tokibi_maguinho".to_owned()
}

fn default_pet_id() -> String {
    "flame_green".to_owned()
}

fn default_stage_side() -> String {
    "right".to_owned()
}

fn default_hud_theme_mode() -> String {
    "auto_world".to_owned()
}

fn default_outfit_id() -> String {
    "musgo_relicario".to_owned()
}

/// Snapshot sincronizado entre janela principal (`.companion-scene`), `dock` e janela flutuante `patrol`.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CompanionPresentationStateV1 {
    /// Identificador estável do contrato.
    pub contract: String,
    /// Versão do esquema persistido/emitido.
    pub schema_version: u16,
    /// Estado visual desejado (`"auto"`, `"idle"`, `"walking"`, `"dancing"`, `"working"`, `"focus"`, `"cast"`, `"warning"` ou `"sleeping"`).
    pub state_mode: String,
    /// Cenário panorâmico desejado (`"auto"` ou um dos `17` mundos `1100×144 px`: `4` clássicos recriados, `8` de Pérola/Obsidiana, `4` biomas e `"natal_vila_festiva"`).
    pub world_mode: String,
    /// Indica se o usuário habilitou a patrulha flutuante sobre a barra de tarefas Windows.
    pub patrol_enabled: bool,
    /// Indica se a WebView `patrol` está atualmente visível e posicionada.
    pub patrol_visible: bool,
    /// Personagem ativo selecionado na cena da Companion (`"tokibi_maguinho"` = Tokibi central, `"tokibi_v5"` = Nori, `"tokibi_pearl"` = Mochi, `"tokibi_obsidian"` = Susu ou `"tokibi_spirits_duo"` = Mochi & Susu).
    #[serde(default = "default_character_id")]
    pub character_id: String,
    /// Traje modular ativo para o Tokibi (`"musgo_relicario"`, `"obsidiana_arcana"`, `"marfim_solar"` ou `"carmesim_forja"`).
    #[serde(default = "default_outfit_id")]
    pub outfit_id: String,
    /// Familiar/Pet ativo acoplado à cena e barra de tarefas (`"flame_green"`, `"lantern_green"` ou `"orb_astral"`).
    #[serde(default = "default_pet_id")]
    pub pet_id: String,
    /// Lado do palco onde a Companion pisa (`"right"` ou `"left"`).
    #[serde(default = "default_stage_side")]
    pub stage_side: String,
    /// Modo de tema cromático do Card de Progressão Ativa e Cápsula (`"auto_world"` ou `"generic_bronze"`).
    #[serde(default = "default_hud_theme_mode")]
    pub hud_theme_mode: String,
}

impl Default for CompanionPresentationStateV1 {
    fn default() -> Self {
        Self {
            contract: COMPANION_CONTRACT_ID.to_owned(),
            schema_version: COMPANION_SCHEMA_VERSION,
            state_mode: "auto".to_owned(),
            world_mode: "auto".to_owned(),
            patrol_enabled: false,
            patrol_visible: false,
            character_id: default_character_id(),
            outfit_id: default_outfit_id(),
            pet_id: default_pet_id(),
            stage_side: default_stage_side(),
            hud_theme_mode: default_hud_theme_mode(),
        }
    }
}
