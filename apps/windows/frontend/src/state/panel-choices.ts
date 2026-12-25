/** O que cada cartão mostra, conforme a escolha da pessoa. Sem escolha salva, mostra tudo. As regras são as de `card_choices.rs`. */
import type {
  GadgetsAiSessionItem,
  GadgetsDiskTelemetry,
  GadgetsGithubPrItem,
  GadgetsGithubSummary,
  GadgetsGpu,
  GadgetsNotificationItem,
} from "./gadgets-hub.js";
import { optionLines } from "./panel-devices.js";

type Options = Record<string, string> | undefined;

/** Pull requests de uma parte do cartão e o total deles. */
interface PullsPart {
  items: GadgetsGithubPrItem[];
  total: number;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Testa um nome contra os itens marcados. Com a lista vazia, qualquer nome passa. */
function picker(options: Options, key: string): (name: string) => boolean {
  const items = optionLines(options?.[key]);
  return (name) => !items.length || items.some((item) => same(item, name));
}

/** Memória, memória de vídeo e discos escolhidos em `items`. Um disco desconectado fica de fora até voltar. */
export function cardMeters<T extends Pick<GadgetsDiskTelemetry, "mount">>(
  options: Options,
  system: { gpuVramTotalMb?: number; disks?: readonly T[] },
): { ram: boolean; vram: boolean; disks: T[] } {
  const has = picker(options, "items");
  return {
    ram: has("ram"),
    vram: has("vram") && (system.gpuVramTotalMb ?? 0) > 0,
    disks: (system.disks ?? []).filter((disk) => has(disk.mount)),
  };
}

/** Placa de vídeo escolhida em `gpu`: `undefined` sem escolha e `null` quando ela não está neste PC.
 * Um host anterior não envia a lista. Nesse caso vale a placa principal.
 */
export function cardGpu(options: Options, gpus: readonly GadgetsGpu[] | undefined): GadgetsGpu | null | undefined {
  const wanted = options?.gpu?.trim();
  if (!wanted || !gpus) return undefined;
  return gpus.find((gpu) => same(gpu.name, wanted)) ?? null;
}

/** Sessões de IA dos programas marcados em `providers`. Com `hideIdle`, as ociosas ficam de fora. */
export function cardSessions(options: Options, sessions: readonly GadgetsAiSessionItem[] | undefined): GadgetsAiSessionItem[] {
  const has = picker(options, "providers");
  const hideIdle = options?.hideIdle?.trim() === "true";
  return (sessions ?? []).filter((item) => has(item.provider) && !(hideIdle && item.state === "idle"));
}

/** Pull requests dos repositórios marcados em `repos`, na parte escolhida em `show` (`review`, `mine` ou as duas).
 * Sem repositório marcado, os totais são os do GitHub, que podem passar da lista recebida.
 */
export function cardPulls(
  options: Options,
  summary: Pick<GadgetsGithubSummary, "reviewRequests" | "myPrs" | "reviewRequestedCount" | "openPrsCount">,
): { review: PullsPart | null; mine: PullsPart | null } {
  const has = picker(options, "repos");
  const all = !optionLines(options?.repos).length;
  const show = options?.show?.trim();
  const part = (list: readonly GadgetsGithubPrItem[], total: number): PullsPart => {
    const items = list.filter((pr) => has(pr.repo));
    return { items, total: all ? total : items.length };
  };
  return {
    review: show === "mine" ? null : part(summary.reviewRequests, summary.reviewRequestedCount),
    mine: show === "review" ? null : part(summary.myPrs, summary.openPrsCount),
  };
}

/** Avisos que entram no cartão: o nível em `level` (`warn` ou `error`) e o texto em `match`. */
export function cardNotices<T extends Pick<GadgetsNotificationItem, "title" | "text" | "level">>(options: Options, items: readonly T[]): T[] {
  const level = options?.level?.trim();
  const wanted = options?.match?.trim().toLowerCase() ?? "";
  return items.filter((item) => (level === "error" ? item.level === "error" : level === "warn" ? item.level === "warn" || item.level === "error" : true)
    && (!wanted || `${item.title} ${item.text}`.toLowerCase().includes(wanted)));
}

/** Total de pull requests abertos, no singular quando é um só. */
export const openPullsText = (total: number): string => (total === 1 ? "1 PR aberto" : `${total} PRs abertos`);
