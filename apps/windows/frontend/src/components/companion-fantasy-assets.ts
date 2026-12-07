import type {
  CompanionCharacterId,
  CompanionOutfitId,
  CompanionStateId,
  CompanionWorldId,
} from "../services/companion.js";

// --- Spritesheets `tokibi_128` (`8` colunas) ---
import tk128IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_idle_grid.png";
import tk128WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_walking_grid.png";
import tk128WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_working_grid.png";
import tk128FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_focus_grid.png";
import tk128CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_cast_grid.png";
import tk128WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_warning_grid.png";
import tk128SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_128_sleeping_grid.png";

// --- Spritesheets `tokibi_96` (`8` colunas · palco `.companion-scene` proporcional `96×96`) ---
import tk96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_idle_grid.png";
import tk96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_walking_grid.png";
import tk96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_working_grid.png";
import tk96FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_focus_grid.png";
import tk96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_cast_grid.png";
import tk96WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_warning_grid.png";
import tk96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_96_sleeping_grid.png";

// --- Spritesheets `tokibi_64` (`8` colunas) ---
import tk64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_idle_grid.png";
import tk64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_walking_grid.png";
import tk64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_working_grid.png";
import tk64FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_focus_grid.png";
import tk64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_cast_grid.png";
import tk64WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_warning_grid.png";
import tk64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_64_sleeping_grid.png";

// --- 4 Cenários Clássicos Recriados (`1100×144 px × 64q`, grade `2×32`) ---
import sc01FullUrl from "../../../assets/companion-dark-fantasy/scenes/scene_noite_cidadela_lunar_full_grid.png";
import sc02FullUrl from "../../../assets/companion-dark-fantasy/scenes/scene_santuario_fogueira_arcana_full_grid.png";
import sc03FullUrl from "../../../assets/companion-dark-fantasy/scenes/scene_forja_cidadela_vulcanica_full_grid.png";
import sc04FullUrl from "../../../assets/companion-dark-fantasy/scenes/scene_arvore_astral_dourada_full_grid.png";

// --- Spritesheets `tokibi_pearl` (`96×96` palco e `64×64` Dock/Taskbar nos `7` estados + meia-volta `turn 24q`) ---
import pearl96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_idle_grid.png";
import pearl96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_walking_grid.png";
import pearl96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_turn_grid.png";
import pearl96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_working_grid.png";
import pearl96FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_focus_grid.png";
import pearl96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_cast_grid.png";
import pearl96WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_warning_grid.png";
import pearl96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_96_sleeping_grid.png";

import pearl64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_idle_grid.png";
import pearl64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_walking_grid.png";
import pearl64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_turn_grid.png";
import pearl64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_working_grid.png";
import pearl64FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_focus_grid.png";
import pearl64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_cast_grid.png";
import pearl64WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_warning_grid.png";
import pearl64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_pearl_64_sleeping_grid.png";

// --- Spritesheets `tokibi_obsidian` (`96×96` palco e `64×64` Dock/Taskbar nos `7` estados + meia-volta `turn 24q`) ---
import obsidian96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_idle_grid.png";
import obsidian96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_walking_grid.png";
import obsidian96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_turn_grid.png";
import obsidian96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_working_grid.png";
import obsidian96FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_focus_grid.png";
import obsidian96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_cast_grid.png";
import obsidian96WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_warning_grid.png";
import obsidian96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_96_sleeping_grid.png";

import obsidian64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_idle_grid.png";
import obsidian64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_walking_grid.png";
import obsidian64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_turn_grid.png";
import obsidian64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_working_grid.png";
import obsidian64FocusUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_focus_grid.png";
import obsidian64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_cast_grid.png";
import obsidian64WarningUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_warning_grid.png";
import obsidian64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_obsidian_64_sleeping_grid.png";

// --- `8` Cenários VFX (`1100×144 px × 64q`, grade `2×32`) para Tokibi Pérola e Tokibi Obsidiana ---
import scPearl01Url from "../../../assets/companion-dark-fantasy/scenes/scene_pearl_bosque_vagalumes_full_grid.png";
import scPearl02Url from "../../../assets/companion-dark-fantasy/scenes/scene_pearl_clareira_nevoa_full_grid.png";
import scPearl03Url from "../../../assets/companion-dark-fantasy/scenes/scene_pearl_galeria_relogios_full_grid.png";
import scPearl04Url from "../../../assets/companion-dark-fantasy/scenes/scene_pearl_crepusculo_escarlate_full_grid.png";
import scObsidian01Url from "../../../assets/companion-dark-fantasy/scenes/scene_obsidian_catedral_lua_full_grid.png";
import scObsidian02Url from "../../../assets/companion-dark-fantasy/scenes/scene_obsidian_floresta_esmeralda_full_grid.png";
import scObsidian03Url from "../../../assets/companion-dark-fantasy/scenes/scene_obsidian_ruinas_fogo_full_grid.png";
import scObsidian04Url from "../../../assets/companion-dark-fantasy/scenes/scene_obsidian_torre_meia_noite_full_grid.png";

// --- `4` Novos Biomas (`1100×144 px × 64q`, grade `2×32`) ---
import scNovoAuroraUrl from "../../../assets/companion-dark-fantasy/scenes/scene_santuario_aurora_boreal_full_grid.png";
import scNovoPantanoUrl from "../../../assets/companion-dark-fantasy/scenes/scene_pantano_flores_titanicas_full_grid.png";
import scNovoPortalUrl from "../../../assets/companion-dark-fantasy/scenes/scene_portal_ilhas_nuvens_full_grid.png";
import scNovoCostaUrl from "../../../assets/companion-dark-fantasy/scenes/scene_costa_crepusculo_cumulos_full_grid.png";

// --- Edição Especial de Natal (`1100×144 px × 64q`, grade `2×32`) ---
import scNatalUrl from "../../../assets/companion-dark-fantasy/scenes/scene_natal_vila_festiva_full_grid.png";

// --- Spritesheets **Maguinho Errante** (`4` trajes CLUT × `96×96` palco e `64×64` Dock/Taskbar × `7` ciclos com `turn 24q`) ---
import magMusgo96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_idle_grid.png";
import magMusgo96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_walking_grid.png";
import magMusgo96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_turn_grid.png";
import magMusgo96DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_dancing_grid.png";
import magMusgo96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_working_grid.png";
import magMusgo96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_cast_grid.png";
import magMusgo96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_96_sleeping_grid.png";
import magMusgo64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_idle_grid.png";
import magMusgo64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_walking_grid.png";
import magMusgo64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_turn_grid.png";
import magMusgo64DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_dancing_grid.png";
import magMusgo64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_working_grid.png";
import magMusgo64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_cast_grid.png";
import magMusgo64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_musgo_relicario_64_sleeping_grid.png";

import magObs96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_idle_grid.png";
import magObs96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_walking_grid.png";
import magObs96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_turn_grid.png";
import magObs96DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_dancing_grid.png";
import magObs96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_working_grid.png";
import magObs96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_cast_grid.png";
import magObs96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_96_sleeping_grid.png";
import magObs64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_idle_grid.png";
import magObs64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_walking_grid.png";
import magObs64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_turn_grid.png";
import magObs64DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_dancing_grid.png";
import magObs64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_working_grid.png";
import magObs64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_cast_grid.png";
import magObs64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_obsidiana_arcana_64_sleeping_grid.png";

import magMarfim96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_idle_grid.png";
import magMarfim96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_walking_grid.png";
import magMarfim96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_turn_grid.png";
import magMarfim96DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_dancing_grid.png";
import magMarfim96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_working_grid.png";
import magMarfim96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_cast_grid.png";
import magMarfim96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_96_sleeping_grid.png";
import magMarfim64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_idle_grid.png";
import magMarfim64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_walking_grid.png";
import magMarfim64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_turn_grid.png";
import magMarfim64DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_dancing_grid.png";
import magMarfim64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_working_grid.png";
import magMarfim64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_cast_grid.png";
import magMarfim64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_marfim_solar_64_sleeping_grid.png";

import magCarm96IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_idle_grid.png";
import magCarm96WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_walking_grid.png";
import magCarm96TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_turn_grid.png";
import magCarm96DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_dancing_grid.png";
import magCarm96WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_working_grid.png";
import magCarm96CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_cast_grid.png";
import magCarm96SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_96_sleeping_grid.png";
import magCarm64IdleUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_idle_grid.png";
import magCarm64WalkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_walking_grid.png";
import magCarm64TurnUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_turn_grid.png";
import magCarm64DancingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_dancing_grid.png";
import magCarm64WorkingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_working_grid.png";
import magCarm64CastUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_cast_grid.png";
import magCarm64SleepingUrl from "../../../assets/companion-dark-fantasy/sprites/tokibi_maguinho_carmesim_forja_64_sleeping_grid.png";

/** Identificadores das `4` camadas modulares *parallax-ready* de cada cenário panorâmico. */
export type CompanionSceneLayerId =
  | "L0_sky_celestial"
  | "L1_far_silhouette"
  | "L2_mid_landmark"
  | "L3_stage_fx_vignette";

/** Especificação de um spritesheet em grade uniforme (`cols × rows`). */
export interface CompanionSpriteSheetSpec {
  url: string;
  size: 64 | 96 | 128;
  frames: number;
  cols: number;
  label: string;
}

/** Especificação de um dos `17` cenários panorâmicos (`1100×144 px`, `64q`). */
export interface CompanionSceneWorldSpec {
  id: CompanionWorldId;
  title: string;
  shortLabel: string;
  subtitle: string;
  defaultState: CompanionStateId;
  frames: number;
  cols: number;
  width: number;
  height: number;
  layers: Readonly<Record<CompanionSceneLayerId, string>>;
}

/** Dimensões nativas do panorama e posição proporcional da `tokibi_96` sobre o terraço direito. */
export const COMPANION_STAGE_GEOMETRY = {
  width: 480,
  height: 144,
  tokibiSize: 96,
  tokibiX: 366,
  tokibiY: 38,
  frameDurationMs: 75,
} as const;

/** Ordem exata das `4` camadas do fundo para o palco focal. */
export const COMPANION_SCENE_LAYER_ORDER: readonly CompanionSceneLayerId[] = [
  "L0_sky_celestial",
  "L1_far_silhouette",
  "L2_mid_landmark",
  "L3_stage_fx_vignette",
];

/** Registro fechado dos spritesheets `tokibi_128` (`8` colunas). */
export const TOKIBI_128_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: tk128IdleUrl, size: 128, frames: 72, cols: 8, label: "Vigília Encapuzada" },
  walking: { url: tk128WalkingUrl, size: 128, frames: 64, cols: 8, label: "Patrulha com Lampião" },
  dancing: { url: tk128CastUrl, size: 128, frames: 96, cols: 8, label: "Dançando" },
  working: { url: tk128WorkingUrl, size: 128, frames: 64, cols: 8, label: "Forja Arcana" },
  focus: { url: tk128FocusUrl, size: 128, frames: 64, cols: 8, label: "Estudo Astral" },
  cast: { url: tk128CastUrl, size: 128, frames: 96, cols: 8, label: "Conjuração" },
  warning: { url: tk128WarningUrl, size: 128, frames: 64, cols: 8, label: "Alerta Crítico" },
  sleeping: { url: tk128SleepingUrl, size: 128, frames: 64, cols: 8, label: "Descanso & Pausa" },
};

/** Registro fechado dos spritesheets `tokibi_96` para palco `.companion-scene` com respiro celeste. */
export const TOKIBI_96_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: tk96IdleUrl, size: 96, frames: 72, cols: 8, label: "Vigília Encapuzada" },
  walking: { url: tk96WalkingUrl, size: 96, frames: 64, cols: 8, label: "Patrulha com Lampião" },
  dancing: { url: tk96CastUrl, size: 96, frames: 96, cols: 8, label: "Dançando" },
  working: { url: tk96WorkingUrl, size: 96, frames: 64, cols: 8, label: "Forja Arcana" },
  focus: { url: tk96FocusUrl, size: 96, frames: 64, cols: 8, label: "Estudo Astral" },
  cast: { url: tk96CastUrl, size: 96, frames: 96, cols: 8, label: "Conjuração" },
  warning: { url: tk96WarningUrl, size: 96, frames: 64, cols: 8, label: "Alerta Crítico" },
  sleeping: { url: tk96SleepingUrl, size: 96, frames: 64, cols: 8, label: "Descanso & Pausa" },
};

/** Registro fechado dos spritesheets `tokibi_64` para Dock e Patrulha na Barra de Tarefas Windows. */
export const TOKIBI_64_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: tk64IdleUrl, size: 64, frames: 72, cols: 8, label: "Vigília Encapuzada" },
  walking: { url: tk64WalkingUrl, size: 64, frames: 64, cols: 8, label: "Patrulha com Lampião" },
  dancing: { url: tk64CastUrl, size: 64, frames: 96, cols: 8, label: "Dançando" },
  working: { url: tk64WorkingUrl, size: 64, frames: 64, cols: 8, label: "Forja Arcana" },
  focus: { url: tk64FocusUrl, size: 64, frames: 64, cols: 8, label: "Estudo Astral" },
  cast: { url: tk64CastUrl, size: 64, frames: 96, cols: 8, label: "Conjuração" },
  warning: { url: tk64WarningUrl, size: 64, frames: 64, cols: 8, label: "Alerta Crítico" },
  sleeping: { url: tk64SleepingUrl, size: 64, frames: 64, cols: 8, label: "Descanso & Pausa" },
};

/** Registro dos spritesheets `96×96` do Companion **Tokibi Pérola** (`tokibi_pearl`). */
export const PEARL_96_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: pearl96IdleUrl, size: 96, frames: 72, cols: 8, label: "Espírito Pérola" },
  walking: { url: pearl96WalkingUrl, size: 96, frames: 64, cols: 8, label: "Patrulha Pérola" },
  dancing: { url: pearl96CastUrl, size: 96, frames: 96, cols: 8, label: "Dançando" },
  working: { url: pearl96WorkingUrl, size: 96, frames: 64, cols: 8, label: "Pulso Ciano" },
  focus: { url: pearl96FocusUrl, size: 96, frames: 64, cols: 8, label: "Foco Luminoso" },
  cast: { url: pearl96CastUrl, size: 96, frames: 96, cols: 8, label: "Descarga Relâmpago" },
  warning: { url: pearl96WarningUrl, size: 96, frames: 64, cols: 8, label: "Alerta Relâmpago" },
  sleeping: { url: pearl96SleepingUrl, size: 96, frames: 64, cols: 8, label: "Repouso Pérola" },
};

/** Registro dos spritesheets `64×64` do Companion **Tokibi Pérola** para Dock e Barra de Tarefas. */
export const PEARL_64_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: pearl64IdleUrl, size: 64, frames: 72, cols: 8, label: "Espírito Pérola" },
  walking: { url: pearl64WalkingUrl, size: 64, frames: 64, cols: 8, label: "Patrulha Pérola" },
  dancing: { url: pearl64CastUrl, size: 64, frames: 96, cols: 8, label: "Dançando" },
  working: { url: pearl64WorkingUrl, size: 64, frames: 64, cols: 8, label: "Pulso Ciano" },
  focus: { url: pearl64FocusUrl, size: 64, frames: 64, cols: 8, label: "Foco Luminoso" },
  cast: { url: pearl64CastUrl, size: 64, frames: 96, cols: 8, label: "Descarga Relâmpago" },
  warning: { url: pearl64WarningUrl, size: 64, frames: 64, cols: 8, label: "Alerta Relâmpago" },
  sleeping: { url: pearl64SleepingUrl, size: 64, frames: 64, cols: 8, label: "Repouso Pérola" },
};

/** Registro dos spritesheets `96×96` do Companion **Tokibi Obsidiana** (`tokibi_obsidian`). */
export const OBSIDIAN_96_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: obsidian96IdleUrl, size: 96, frames: 72, cols: 8, label: "Espírito Obsidiana" },
  walking: { url: obsidian96WalkingUrl, size: 96, frames: 64, cols: 8, label: "Patrulha Obsidiana" },
  dancing: { url: obsidian96CastUrl, size: 96, frames: 96, cols: 8, label: "Dançando" },
  working: { url: obsidian96WorkingUrl, size: 96, frames: 64, cols: 8, label: "Chama Arcana" },
  focus: { url: obsidian96FocusUrl, size: 96, frames: 64, cols: 8, label: "Foco Noturno" },
  cast: { url: obsidian96CastUrl, size: 96, frames: 96, cols: 8, label: "Chama-Cristal" },
  warning: { url: obsidian96WarningUrl, size: 96, frames: 64, cols: 8, label: "Alerta Obsidiana" },
  sleeping: { url: obsidian96SleepingUrl, size: 96, frames: 64, cols: 8, label: "Repouso Obsidiana" },
};

/** Registro dos spritesheets `64×64` do Companion **Tokibi Obsidiana** para Dock e Barra de Tarefas. */
export const OBSIDIAN_64_SHEETS: Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> = {
  idle: { url: obsidian64IdleUrl, size: 64, frames: 72, cols: 8, label: "Espírito Obsidiana" },
  walking: { url: obsidian64WalkingUrl, size: 64, frames: 64, cols: 8, label: "Patrulha Obsidiana" },
  dancing: { url: obsidian64CastUrl, size: 64, frames: 96, cols: 8, label: "Dançando" },
  working: { url: obsidian64WorkingUrl, size: 64, frames: 64, cols: 8, label: "Chama Arcana" },
  focus: { url: obsidian64FocusUrl, size: 64, frames: 64, cols: 8, label: "Foco Noturno" },
  cast: { url: obsidian64CastUrl, size: 64, frames: 96, cols: 8, label: "Chama-Cristal" },
  warning: { url: obsidian64WarningUrl, size: 64, frames: 64, cols: 8, label: "Alerta Obsidiana" },
  sleeping: { url: obsidian64SleepingUrl, size: 64, frames: 64, cols: 8, label: "Repouso Obsidiana" },
};

/** Monta tabela de `8` estados para um traje CLUT do **Maguinho Errante** em `96×96` ou `64×64`. */
function buildMaguinhoOutfitSheets(
  size: 64 | 96,
  urls: { idle: string; walking: string; dancing: string; working: string; cast: string; sleeping: string },
): Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>> {
  return {
    idle: { url: urls.idle, size, frames: 24, cols: 8, label: "Vigília do Maguinho" },
    walking: { url: urls.walking, size, frames: 16, cols: 8, label: "Caminhada Errante" },
    dancing: { url: urls.dancing, size, frames: 24, cols: 8, label: "Dançando" },
    working: { url: urls.working, size, frames: 24, cols: 8, label: "Forja Esmeralda" },
    focus: { url: urls.working, size, frames: 24, cols: 8, label: "Foco no Santuário" },
    cast: { url: urls.cast, size, frames: 24, cols: 8, label: "Conjuração Esmeralda" },
    warning: { url: urls.cast, size, frames: 24, cols: 8, label: "Alerta Arcano" },
    sleeping: { url: urls.sleeping, size, frames: 24, cols: 8, label: "Vigília Noturna" },
  };
}

/** Registro dos spritesheets `96×96` do **Maguinho Errante** nos `4` trajes modulares (`MAGUINHO_OUTFITS`). */
export const MAGUINHO_OUTFIT_96_SHEETS: Readonly<
  Record<CompanionOutfitId, Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>>>
> = {
  musgo_relicario: buildMaguinhoOutfitSheets(96, {
    idle: magMusgo96IdleUrl,
    walking: magMusgo96WalkingUrl,
    dancing: magMusgo96DancingUrl,
    working: magMusgo96WorkingUrl,
    cast: magMusgo96CastUrl,
    sleeping: magMusgo96SleepingUrl,
  }),
  obsidiana_arcana: buildMaguinhoOutfitSheets(96, {
    idle: magObs96IdleUrl,
    walking: magObs96WalkingUrl,
    dancing: magObs96DancingUrl,
    working: magObs96WorkingUrl,
    cast: magObs96CastUrl,
    sleeping: magObs96SleepingUrl,
  }),
  marfim_solar: buildMaguinhoOutfitSheets(96, {
    idle: magMarfim96IdleUrl,
    walking: magMarfim96WalkingUrl,
    dancing: magMarfim96DancingUrl,
    working: magMarfim96WorkingUrl,
    cast: magMarfim96CastUrl,
    sleeping: magMarfim96SleepingUrl,
  }),
  carmesim_forja: buildMaguinhoOutfitSheets(96, {
    idle: magCarm96IdleUrl,
    walking: magCarm96WalkingUrl,
    dancing: magCarm96DancingUrl,
    working: magCarm96WorkingUrl,
    cast: magCarm96CastUrl,
    sleeping: magCarm96SleepingUrl,
  }),
};

/** Registro dos spritesheets `64×64` do **Maguinho Errante** (Dock & Taskbar) nos `4` trajes modulares. */
export const MAGUINHO_OUTFIT_64_SHEETS: Readonly<
  Record<CompanionOutfitId, Readonly<Record<CompanionStateId, CompanionSpriteSheetSpec>>>
> = {
  musgo_relicario: buildMaguinhoOutfitSheets(64, {
    idle: magMusgo64IdleUrl,
    walking: magMusgo64WalkingUrl,
    dancing: magMusgo64DancingUrl,
    working: magMusgo64WorkingUrl,
    cast: magMusgo64CastUrl,
    sleeping: magMusgo64SleepingUrl,
  }),
  obsidiana_arcana: buildMaguinhoOutfitSheets(64, {
    idle: magObs64IdleUrl,
    walking: magObs64WalkingUrl,
    dancing: magObs64DancingUrl,
    working: magObs64WorkingUrl,
    cast: magObs64CastUrl,
    sleeping: magObs64SleepingUrl,
  }),
  marfim_solar: buildMaguinhoOutfitSheets(64, {
    idle: magMarfim64IdleUrl,
    walking: magMarfim64WalkingUrl,
    dancing: magMarfim64DancingUrl,
    working: magMarfim64WorkingUrl,
    cast: magMarfim64CastUrl,
    sleeping: magMarfim64SleepingUrl,
  }),
  carmesim_forja: buildMaguinhoOutfitSheets(64, {
    idle: magCarm64IdleUrl,
    walking: magCarm64WalkingUrl,
    dancing: magCarm64DancingUrl,
    working: magCarm64WorkingUrl,
    cast: magCarm64CastUrl,
    sleeping: magCarm64SleepingUrl,
  }),
};

/** Folhas dedicadas de meia-volta (`turn 24q`) dos espíritos **Mochi & Susu** (`64×64` e `96×96`). */
export const SPIRIT_TURN_SHEETS = {
  pearl_64: { url: pearl64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta Mochi" },
  pearl_96: { url: pearl96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta Mochi" },
  obsidian_64: { url: obsidian64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta Susu" },
  obsidian_96: { url: obsidian96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta Susu" },
} as const;

/** Folhas dedicadas de meia-volta (`turn 24q`) do **Tokibi** (mago central) nos `4` trajes (`64×64` e `96×96`). */
export const MAGUINHO_TURN_SHEETS: Readonly<
  Record<CompanionOutfitId, Readonly<Record<64 | 96, CompanionSpriteSheetSpec>>>
> = {
  musgo_relicario: {
    64: { url: magMusgo64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
    96: { url: magMusgo96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
  },
  obsidiana_arcana: {
    64: { url: magObs64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
    96: { url: magObs96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
  },
  marfim_solar: {
    64: { url: magMarfim64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
    96: { url: magMarfim96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
  },
  carmesim_forja: {
    64: { url: magCarm64TurnUrl, size: 64, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
    96: { url: magCarm96TurnUrl, size: 96, frames: 24, cols: 8, label: "Meia-Volta do Tokibi" },
  },
};

/** Resolve o spritesheet de meia-volta frontal (`turn 24q`) do **Maguinho Errante** no traje e tamanho informados.
 * @param outfitId Traje modular selecionado (`"musgo_relicario"` como padrão).
 * @param size Escala (`64` para Patrulha Taskbar ou `96` para o palco).
 */
export function getMaguinhoTurnSheet(
  outfitId: CompanionOutfitId = "musgo_relicario",
  size: 64 | 96 = 64,
): CompanionSpriteSheetSpec {
  return (MAGUINHO_TURN_SHEETS[outfitId] ?? MAGUINHO_TURN_SHEETS.musgo_relicario)[size];
}

/** Resolve o spritesheet `96×96` ou `64×64` correspondente ao personagem, traje e estado ativos.
 * @param characterId Personagem ativo (`"tokibi_v5"`, `"tokibi_maguinho"`, `"tokibi_pearl"`, `"tokibi_obsidian"` ou `"tokibi_spirits_duo"`).
 * @param state Estado comportamental atual.
 * @param size Escala (`96` para `.companion-scene` ou `64` para Dock/Taskbar).
 * @param outfitId Traje modular ativo quando `characterId === "tokibi_maguinho"`.
 */
export function getCharacterStageSheet(
  characterId: CompanionCharacterId,
  state: CompanionStateId,
  size: 64 | 96 = 96,
  outfitId: CompanionOutfitId = "musgo_relicario",
): CompanionSpriteSheetSpec {
  if (characterId === "tokibi_maguinho") {
    const bank = size === 96 ? MAGUINHO_OUTFIT_96_SHEETS : MAGUINHO_OUTFIT_64_SHEETS;
    return (bank[outfitId] ?? bank.musgo_relicario)[state];
  }
  if (characterId === "tokibi_pearl") {
    return size === 96 ? PEARL_96_SHEETS[state] : PEARL_64_SHEETS[state];
  }
  if (characterId === "tokibi_obsidian" || characterId === "tokibi_spirits_duo") {
    return size === 96 ? OBSIDIAN_96_SHEETS[state] : OBSIDIAN_64_SHEETS[state];
  }
  return size === 96 ? TOKIBI_96_SHEETS[state] : TOKIBI_64_SHEETS[state];
}

/** Registro fechado dos `16` mundos Dark Fantasy `1100×144 px` acoplados aos Companions TOKIBI. */
export const COMPANION_SCENE_WORLDS: Readonly<Record<CompanionWorldId, CompanionSceneWorldSpec>> = {
  noite_cidadela_lunar: {
    id: "noite_cidadela_lunar",
    title: "Cidadela Lunar",
    shortLabel: "Cidadela Lunar",
    subtitle: "Aqueduto monumental com cachoeiras, cidadela gótica e lua cheia craterada.",
    defaultState: "idle",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: sc01FullUrl,
      L1_far_silhouette: sc01FullUrl,
      L2_mid_landmark: sc01FullUrl,
      L3_stage_fx_vignette: sc01FullUrl,
    },
  },
  santuario_fogueira_arcana: {
    id: "santuario_fogueira_arcana",
    title: "Fogueira Arcana",
    shortLabel: "Fogueira Arcana",
    subtitle: "Salão de colunas carmesim com fogueira, espada rúnica e espiral de fumaça.",
    defaultState: "working",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: sc02FullUrl,
      L1_far_silhouette: sc02FullUrl,
      L2_mid_landmark: sc02FullUrl,
      L3_stage_fx_vignette: sc02FullUrl,
    },
  },
  forja_cidadela_vulcanica: {
    id: "forja_cidadela_vulcanica",
    title: "Forja Vulcânica",
    shortLabel: "Forja Vulcânica",
    subtitle: "Bastilha de obsidiana sob lua carmesim com cachoeiras de magma e bigorna rúnica.",
    defaultState: "warning",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: sc03FullUrl,
      L1_far_silhouette: sc03FullUrl,
      L2_mid_landmark: sc03FullUrl,
      L3_stage_fx_vignette: sc03FullUrl,
    },
  },
  arvore_astral_dourada: {
    id: "arvore_astral_dourada",
    title: "Árvore Astral",
    shortLabel: "Árvore Astral",
    subtitle: "Árvore luminosa ciano-dourada com astrolábio giratório e cervo sobre lago espelhado.",
    defaultState: "focus",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: sc04FullUrl,
      L1_far_silhouette: sc04FullUrl,
      L2_mid_landmark: sc04FullUrl,
      L3_stage_fx_vignette: sc04FullUrl,
    },
  },
  pearl_bosque_vagalumes: {
    id: "pearl_bosque_vagalumes",
    title: "Lagoa Bioluminescente & Templo Submerso",
    shortLabel: "Bosque",
    subtitle: "Ruínas submersas com peixes e bolhas, cipós pingando gotas e vagalumes.",
    defaultState: "idle",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scPearl01Url,
      L1_far_silhouette: scPearl01Url,
      L2_mid_landmark: scPearl01Url,
      L3_stage_fx_vignette: scPearl01Url,
    },
  },
  pearl_clareira_nevoa: {
    id: "pearl_clareira_nevoa",
    title: "Terraço de Musgo & Floresta da Alvorada",
    shortLabel: "Névoa Alva",
    subtitle: "Blocos de pedra com musgo e flores, corvo na rocha, sol da manhã e folhas em 4 poses.",
    defaultState: "focus",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scPearl02Url,
      L1_far_silhouette: scPearl02Url,
      L2_mid_landmark: scPearl02Url,
      L3_stage_fx_vignette: scPearl02Url,
    },
  },
  pearl_galeria_relogios: {
    id: "pearl_galeria_relogios",
    title: "Grande Salão do Relojoeiro & Rosácea de Vitral",
    shortLabel: "Relógios",
    subtitle: "Bancadas do relojoeiro, Rosácea-Relógio dourada com engrenagens e 3 vitrais góticos.",
    defaultState: "working",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scPearl03Url,
      L1_far_silhouette: scPearl03Url,
      L2_mid_landmark: scPearl03Url,
      L3_stage_fx_vignette: scPearl03Url,
    },
  },
  pearl_crepusculo_escarlate: {
    id: "pearl_crepusculo_escarlate",
    title: "Santuário dos 4 Vitrais Elementais & Horizonte Escarlate",
    shortLabel: "Escarlate",
    subtitle: "4 monólitos de vitral elemental, Mandala Solar girando e floresta escarlate ao pôr do sol.",
    defaultState: "warning",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scPearl04Url,
      L1_far_silhouette: scPearl04Url,
      L2_mid_landmark: scPearl04Url,
      L3_stage_fx_vignette: scPearl04Url,
    },
  },
  obsidian_catedral_lua: {
    id: "obsidian_catedral_lua",
    title: "Necrópole Gótica, Mausoléus & Fogos-Fátuos",
    shortLabel: "Catedral",
    subtitle: "Mausoléus com grade de ferro, Fogos-Fátuos ciano, Catedral Gótica e Lua Azul com morcegos.",
    defaultState: "idle",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scObsidian01Url,
      L1_far_silhouette: scObsidian01Url,
      L2_mid_landmark: scObsidian01Url,
      L3_stage_fx_vignette: scObsidian01Url,
    },
  },
  obsidian_floresta_esmeralda: {
    id: "obsidian_floresta_esmeralda",
    title: "Abismo da Floresta Esmeralda & Altar da Árvore-Medalhão",
    shortLabel: "Esmeralda",
    subtitle: "Domo de rocha rúnica ciano, cristais levitando, névoa turquesa e Templo da Árvore Anciã.",
    defaultState: "focus",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scObsidian02Url,
      L1_far_silhouette: scObsidian02Url,
      L2_mid_landmark: scObsidian02Url,
      L3_stage_fx_vignette: scObsidian02Url,
    },
  },
  obsidian_ruinas_fogo: {
    id: "obsidian_ruinas_fogo",
    title: "Colunata da Pira Arcana & Fissuras de Magma",
    shortLabel: "Ruínas & Fogo",
    subtitle: "Plataforma basáltica sobre magma, colunas com crânios, Pira de Bronze em chamas e viaduto.",
    defaultState: "warning",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scObsidian03Url,
      L1_far_silhouette: scObsidian03Url,
      L2_mid_landmark: scObsidian03Url,
      L3_stage_fx_vignette: scObsidian03Url,
    },
  },
  obsidian_torre_meia_noite: {
    id: "obsidian_torre_meia_noite",
    title: "Observatório da Torre do Relógio & Cidade à Meia-Noite",
    shortLabel: "Meia-Noite",
    subtitle: "Relógio de coluna de bronze, skyline completo da Cidade Gótica, cometa e Torre com Cúpula.",
    defaultState: "working",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scObsidian04Url,
      L1_far_silhouette: scObsidian04Url,
      L2_mid_landmark: scObsidian04Url,
      L3_stage_fx_vignette: scObsidian04Url,
    },
  },
  santuario_aurora_boreal: {
    id: "santuario_aurora_boreal",
    title: "Santuário da Aurora",
    shortLabel: "Aurora",
    subtitle: "Picos nevados sob Aurora Boreal ondulante, ruínas antigas e anel arcano partido.",
    defaultState: "focus",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scNovoAuroraUrl,
      L1_far_silhouette: scNovoAuroraUrl,
      L2_mid_landmark: scNovoAuroraUrl,
      L3_stage_fx_vignette: scNovoAuroraUrl,
    },
  },
  pantano_flores_titanicas: {
    id: "pantano_flores_titanicas",
    title: "Pântano das Flores",
    shortLabel: "Pântano",
    subtitle: "Flores titânicas laranja-ciano, vitórias-régias violetas, casulos verdes e totens rúnicos.",
    defaultState: "idle",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scNovoPantanoUrl,
      L1_far_silhouette: scNovoPantanoUrl,
      L2_mid_landmark: scNovoPantanoUrl,
      L3_stage_fx_vignette: scNovoPantanoUrl,
    },
  },
  portal_ilhas_nuvens: {
    id: "portal_ilhas_nuvens",
    title: "Portal das Nuvens",
    shortLabel: "Portal Nuvens",
    subtitle: "Ilhas flutuantes com Portal Rúnico em vórtice ciano e castelo branco sobre cúmulos.",
    defaultState: "cast",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scNovoPortalUrl,
      L1_far_silhouette: scNovoPortalUrl,
      L2_mid_landmark: scNovoPortalUrl,
      L3_stage_fx_vignette: scNovoPortalUrl,
    },
  },
  costa_crepusculo_cumulos: {
    id: "costa_crepusculo_cumulos",
    title: "Costa do Crepúsculo",
    shortLabel: "Crepúsculo",
    subtitle: "Cúmulos dourado-rosados sobre mar espelhado com cerejeira rosa e bosque de outono.",
    defaultState: "sleeping",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scNovoCostaUrl,
      L1_far_silhouette: scNovoCostaUrl,
      L2_mid_landmark: scNovoCostaUrl,
      L3_stage_fx_vignette: scNovoCostaUrl,
    },
  },
  natal_vila_festiva: {
    id: "natal_vila_festiva",
    title: "Natal",
    shortLabel: "Natal",
    subtitle: "Vila nevada, Grande Árvore, Casinha de Gengibre, Lareira com Papai Noel, Rena Rudolph e lago sob Aurora.",
    defaultState: "idle",
    frames: 64,
    cols: 2,
    width: 1100,
    height: 144,
    layers: {
      L0_sky_celestial: scNatalUrl,
      L1_far_silhouette: scNatalUrl,
      L2_mid_landmark: scNatalUrl,
      L3_stage_fx_vignette: scNatalUrl,
    },
  },
};

/** Cache em memória de `HTMLImageElement` decodificados para compartilhamento entre canvases. */
const loadedImages = new Map<string, HTMLImageElement>();

/** Pré-carrega uma imagem PNG local de forma idempotente e chama `onReady` ao finalizar decodificação.
 * @param url Caminho estático empacotado pelo Vite.
 * @param onReady Callback opcional executado quando a imagem conclui o carregamento.
 */
export function acquireSpriteImage(url: string, onReady?: () => void): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = loadedImages.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = url;
    loadedImages.set(url, img);
  }
  if (onReady && !(img.complete && img.naturalWidth > 0)) {
    img.addEventListener("load", onReady, { once: true });
  }
  return img;
}

/** Desenha um quadro específico de um spritesheet em grade (`cols × rows`) com nitidez pixelada `1:1`.
 * @param ctx Contexto 2D de destino; `imageSmoothingEnabled` é desligado antes da cópia.
 * @param img Folha PNG já carregada.
 * @param frameIndex Índice inteiro do quadro (`0..totalFrames-1`).
 * @param cellW Largura de cada célula em pixels nativos.
 * @param cellH Altura de cada célula em pixels nativos.
 * @param cols Número de colunas da grade.
 * @param dx Posição horizontal inteira de destino no canvas.
 * @param dy Posição vertical inteira de destino no canvas.
 * @param flipX Quando `true`, espelha horizontalmente (ex.: TOKIBI caminhando para a esquerda).
 */
export function drawPixelGridFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  frameIndex: number,
  cellW: number,
  cellH: number,
  cols: number,
  dx = 0,
  dy = 0,
  flipX = false,
): boolean {
  if (!img || !img.complete || img.naturalWidth <= 0) return false;
  const col = frameIndex % cols;
  const row = Math.floor(frameIndex / cols);
  ctx.imageSmoothingEnabled = false;
  if (flipX) {
    ctx.save();
    ctx.translate(dx + cellW, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);
    ctx.restore();
  } else {
    ctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, dx, dy, cellW, cellH);
  }
  return true;
}

/** Sinais ao vivo agregados dos módulos do Tokibi para derivar o mundo e estado automáticos. */
export interface CompanionContextSignals {
  /** Fase atual de Foco (`"idle" | "focus" | "short_break" | "long_break" | "paused"` etc.). */
  focusPhase?: string;
  /** `true` quando há bloqueio ergonômico/atraso crítico ou penalidade de foco. */
  hasWarning?: boolean;
  /** Commits locais ou código ativo detectados no Painel do Desenvolvedor. */
  hasActiveWork?: boolean;
  /** `true` enquanto Música reproduz faixa ativa no provedor WebView2 do Tokibi. */
  musicPlaying?: boolean;
}

/** Traduz sinais ao vivo do Tokibi no par canônico `(estado, cenário)` no modo automático, respeitando os 4 cenários de cada companion.
 * @param signals Sinais leves vindos de Foco, Ritual e Painel do Desenvolvedor.
 * @param characterId Personagem ativo (`"tokibi_v5"` usa os 4 mundos clássicos; `"tokibi_pearl"` e `"tokibi_obsidian"` usam seus 4 cenários VFX).
 */
export function resolveAutoCompanionTarget(
  signals: CompanionContextSignals,
  characterId: CompanionCharacterId = "tokibi_v5",
): {
  state: CompanionStateId;
  world: CompanionWorldId;
} {
  if (characterId === "tokibi_maguinho") {
    if (signals.hasWarning) return { state: "warning", world: "obsidian_ruinas_fogo" };
    if (signals.focusPhase === "focus") return { state: "focus", world: "obsidian_floresta_esmeralda" };
    if (signals.musicPlaying) {
      return {
        state: "dancing",
        world: signals.hasActiveWork ? "santuario_fogueira_arcana" : "obsidian_floresta_esmeralda",
      };
    }
    if (signals.focusPhase === "short_break" || signals.focusPhase === "long_break" || signals.focusPhase === "paused") {
      return { state: "sleeping", world: "noite_cidadela_lunar" };
    }
    if (signals.hasActiveWork) return { state: "working", world: "santuario_fogueira_arcana" };
    return { state: "idle", world: "obsidian_floresta_esmeralda" };
  }
  if (characterId === "tokibi_pearl") {
    if (signals.hasWarning) return { state: "warning", world: "pearl_crepusculo_escarlate" };
    if (signals.focusPhase === "focus") return { state: "focus", world: "pearl_clareira_nevoa" };
    if (signals.musicPlaying) return { state: "dancing", world: "pearl_bosque_vagalumes" };
    if (signals.focusPhase === "short_break" || signals.focusPhase === "long_break" || signals.focusPhase === "paused") {
      return { state: "sleeping", world: "pearl_clareira_nevoa" };
    }
    if (signals.hasActiveWork) return { state: "working", world: "pearl_galeria_relogios" };
    return { state: "idle", world: "pearl_bosque_vagalumes" };
  }
  if (characterId === "tokibi_obsidian" || characterId === "tokibi_spirits_duo") {
    if (signals.hasWarning) return { state: "warning", world: "obsidian_ruinas_fogo" };
    if (signals.focusPhase === "focus") return { state: "focus", world: "obsidian_floresta_esmeralda" };
    if (signals.musicPlaying) return { state: "dancing", world: "obsidian_catedral_lua" };
    if (signals.focusPhase === "short_break" || signals.focusPhase === "long_break" || signals.focusPhase === "paused") {
      return { state: "sleeping", world: "obsidian_torre_meia_noite" };
    }
    if (signals.hasActiveWork) return { state: "working", world: "obsidian_torre_meia_noite" };
    return { state: "idle", world: "obsidian_catedral_lua" };
  }
  if (signals.hasWarning) {
    return { state: "warning", world: "forja_cidadela_vulcanica" };
  }
  if (signals.focusPhase === "focus") {
    return { state: "focus", world: "arvore_astral_dourada" };
  }
  if (signals.musicPlaying) {
    return {
      state: "dancing",
      world: signals.hasActiveWork ? "santuario_fogueira_arcana" : "noite_cidadela_lunar",
    };
  }
  if (signals.focusPhase === "short_break" || signals.focusPhase === "long_break" || signals.focusPhase === "paused") {
    return { state: "sleeping", world: "arvore_astral_dourada" };
  }
  if (signals.hasActiveWork) {
    return { state: "working", world: "santuario_fogueira_arcana" };
  }
  return { state: "idle", world: "noite_cidadela_lunar" };
}
