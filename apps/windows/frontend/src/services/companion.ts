import type { UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Estados animados fechados da Companion TOKIBI nos spritesheets exportados. */
export type CompanionStateId =
  | "idle"
  | "walking"
  | "dancing"
  | "working"
  | "focus"
  | "cast"
  | "warning"
  | "sleeping";

/** Modos aceitos pela seleção de estado (automático ou fixo). */
export type CompanionStateMode = "auto" | CompanionStateId;

/** Identificadores fechados dos `12` cenários panorâmicos (`4` clássicos + `8` cenários VFX de Pérola/Obsidiana). */
export type CompanionWorldId =
  | "noite_cidadela_lunar"
  | "santuario_fogueira_arcana"
  | "forja_cidadela_vulcanica"
  | "arvore_astral_dourada"
  | "pearl_bosque_vagalumes"
  | "pearl_clareira_nevoa"
  | "pearl_galeria_relogios"
  | "pearl_crepusculo_escarlate"
  | "obsidian_catedral_lua"
  | "obsidian_floresta_esmeralda"
  | "obsidian_ruinas_fogo"
  | "obsidian_torre_meia_noite"
  | "santuario_aurora_boreal"
  | "pantano_flores_titanicas"
  | "portal_ilhas_nuvens"
  | "costa_crepusculo_cumulos"
  | "natal_vila_festiva";

/** Modos aceitos pela seleção de mundo/cenário (automático ou fixo). */
export type CompanionWorldMode = "auto" | CompanionWorldId;

/** Identificadores fechados de personagens jogáveis/exibíveis na Companion e patrulha. */
export type CompanionCharacterId =
  | "tokibi_v5"
  | "tokibi_maguinho"
  | "tokibi_pearl"
  | "tokibi_obsidian"
  | "tokibi_spirits_duo";

/** Identificadores fechados dos `4` trajes modulares (CLUT) do Maguinho Errante. */
export type CompanionOutfitId =
  | "musgo_relicario"
  | "obsidiana_arcana"
  | "marfim_solar"
  | "carmesim_forja";

/** Identificadores fechados de familiares/pets exibidos no palco e na cápsula. */
export type CompanionPetId = "flame_green" | "lantern_green" | "orb_astral";

/** Lados disponíveis no palco da cena persistente. */
export type CompanionStageSide = "right" | "left";

/** Modo cromático da HUD de progresso e perfil (`auto_world` adapta por fundo; `generic_bronze` fixa neutro). */
export type CompanionHudThemeMode = "auto_world" | "generic_bronze";

/** Snapshot sincronizado entre janela principal, Dock e janela flutuante de patrulha `patrol`. */
export interface CompanionPresentationState {
  schemaVersion: number;
  stateMode: CompanionStateMode;
  worldMode: CompanionWorldMode;
  patrolEnabled: boolean;
  patrolVisible: boolean;
  characterId: CompanionCharacterId;
  outfitId: CompanionOutfitId;
  petId: CompanionPetId;
  stageSide: CompanionStageSide;
  hudThemeMode: CompanionHudThemeMode;
}

/** Opções parciais aceitas ao atualizar a customização do perfil via IPC. */
export interface CompanionProfileOptions {
  characterId?: CompanionCharacterId;
  outfitId?: CompanionOutfitId;
  petId?: CompanionPetId;
  stageSide?: CompanionStageSide;
  hudThemeMode?: CompanionHudThemeMode;
}

const VALID_STATE_MODES: ReadonlySet<string> = new Set([
  "auto",
  "idle",
  "walking",
  "dancing",
  "working",
  "focus",
  "cast",
  "warning",
  "sleeping",
]);

const VALID_WORLD_MODES: ReadonlySet<string> = new Set([
  "auto",
  "noite_cidadela_lunar",
  "santuario_fogueira_arcana",
  "forja_cidadela_vulcanica",
  "arvore_astral_dourada",
  "pearl_bosque_vagalumes",
  "pearl_clareira_nevoa",
  "pearl_galeria_relogios",
  "pearl_crepusculo_escarlate",
  "obsidian_catedral_lua",
  "obsidian_floresta_esmeralda",
  "obsidian_ruinas_fogo",
  "obsidian_torre_meia_noite",
  "santuario_aurora_boreal",
  "pantano_flores_titanicas",
  "portal_ilhas_nuvens",
  "costa_crepusculo_cumulos",
  "natal_vila_festiva",
]);

// Nori (`tokibi_v5`), Mochi (`tokibi_pearl`), Susu (`tokibi_obsidian`) e `tokibi_spirits_duo` foram
// desabilitados temporariamente enquanto preparamos o conceito dos Guardiões do Brasil.
const VALID_CHARACTERS: ReadonlySet<string> = new Set(["tokibi_maguinho"]);

const VALID_OUTFITS: ReadonlySet<string> = new Set([
  "musgo_relicario",
  "obsidiana_arcana",
  "marfim_solar",
  "carmesim_forja",
]);

const VALID_PETS: ReadonlySet<string> = new Set(["flame_green", "lantern_green", "orb_astral"]);

/** Valida e normaliza payload de estado recebido de IPC/eventos para valores fechados seguros.
 * @param raw Objeto desconhecido vindo do backend Tauri.
 */
export function validateCompanionState(raw: unknown): CompanionPresentationState | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<CompanionPresentationState>;
  const stateMode = typeof candidate.stateMode === "string" && VALID_STATE_MODES.has(candidate.stateMode)
    ? (candidate.stateMode as CompanionStateMode)
    : "auto";
  const worldMode = typeof candidate.worldMode === "string" && VALID_WORLD_MODES.has(candidate.worldMode)
    ? (candidate.worldMode as CompanionWorldMode)
    : "auto";
  const characterId = typeof candidate.characterId === "string" && VALID_CHARACTERS.has(candidate.characterId)
    ? (candidate.characterId as CompanionCharacterId)
    : "tokibi_maguinho";
  const outfitId = typeof candidate.outfitId === "string" && VALID_OUTFITS.has(candidate.outfitId)
    ? (candidate.outfitId as CompanionOutfitId)
    : "musgo_relicario";
  const petId = typeof candidate.petId === "string" && VALID_PETS.has(candidate.petId)
    ? (candidate.petId as CompanionPetId)
    : "flame_green";
  const stageSide: CompanionStageSide = candidate.stageSide === "left" ? "left" : "right";
  const hudThemeMode: CompanionHudThemeMode = candidate.hudThemeMode === "generic_bronze"
    ? "generic_bronze"
    : "auto_world";

  return {
    schemaVersion: typeof candidate.schemaVersion === "number" ? candidate.schemaVersion : 1,
    stateMode,
    worldMode,
    patrolEnabled: Boolean(candidate.patrolEnabled),
    patrolVisible: Boolean(candidate.patrolVisible),
    characterId,
    outfitId,
    petId,
    stageSide,
    hudThemeMode,
  };
}

/** Consulta o snapshot atual da Companion e patrulha no backend Rust. */
export function getCompanionState(): Promise<CompanionPresentationState> {
  return invoke<CompanionPresentationState>("get_companion_state");
}

/** Atualiza modo visual de estado/cenário e customização do perfil da Companion sincronizando todas as janelas.
 * @param stateMode Modo de animação (`"auto"` ou estado fixo).
 * @param worldMode Cenário modular (`"auto"` ou um dos `17` mundos).
 * @param options Campos opcionais de perfil (`characterId`, `outfitId`, `petId`, `stageSide`, `hudThemeMode`).
 */
export function setCompanionPresentation(
  stateMode: CompanionStateMode,
  worldMode: CompanionWorldMode,
  options: CompanionProfileOptions = {},
): Promise<CompanionPresentationState> {
  return invoke<CompanionPresentationState>("set_companion_presentation", {
    stateMode,
    worldMode,
    characterId: options.characterId ?? null,
    outfitId: options.outfitId ?? null,
    petId: options.petId ?? null,
    stageSide: options.stageSide ?? null,
    hudThemeMode: options.hudThemeMode ?? null,
  });
}

/** Ativa ou oculta a janela flutuante click-through de patrulha sobre a barra de tarefas Windows.
 * @param enabled `true` ativa a caminhada sobre a taskbar; `false` oculta imediatamente.
 */
export function setCompanionPatrolEnabled(enabled: boolean): Promise<CompanionPresentationState> {
  return invoke<CompanionPresentationState>("set_companion_patrol_enabled", { enabled });
}

/** Notifica ao backend que a janela flutuante `patrol` terminou de hidratar seus sprites `64×64`. */
export function signalPatrolWindowReady(): Promise<CompanionPresentationState> {
  return invoke<CompanionPresentationState>("patrol_window_ready");
}

/** Ouve mudanças sincronizadas em `tokibi-companion-state`.
 * @param handler Callback chamado com o estado já validado.
 */
export function listenCompanionState(
  handler: (state: CompanionPresentationState) => void,
): Promise<UnlistenFn> {
  return listen<unknown>("tokibi-companion-state", (event) => {
    const validated = validateCompanionState(event.payload);
    if (validated) handler(validated);
  });
}
