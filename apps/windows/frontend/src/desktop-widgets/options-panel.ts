import { invoke } from "@tauri-apps/api/core";
import { bindCalendarBox, renderCalendarBox } from "../components/calendar-accounts";
import { action, make, serviceBox, stepList } from "../components/service-box";
import { renderDesktopManual } from "../components/widget-manual-view";
import type { SetupStep } from "../services/widget-setup";
import { chooseWeatherPlace, locateWeatherPlace, type WeatherPlaceCandidate } from "../services/weather";
import { areaSizesOf } from "./area-model";
import type { Feeds } from "./bar-feeds";
import { AREA_SETUP, BAR_SETUP, widgetById, widgetClickLines } from "./catalog";
import { BAR_UID } from "./model";
import { fillConfigEditor, isConfigurable, MAX_FOLDERS, MAX_SHELF, parseFoldersConfig, parseShelfConfig, provideShortcutChoices, type ShortcutChoice } from "./widget-config";
import { guideFeeds, widgetGuide, type GuideFix } from "./widget-guide";

/** Diz se o painel está ajustando um widget da barra de tarefas. @param card Cartão. */
const isBar = (card: OptionsCard): boolean => card.uid.startsWith(BAR_UID);

/**
 * Cartão que o painel ajusta, como a janela principal o entrega. Um widget da barra vem com `bar:` e o tipo dele em
 * `uid`, a largura (1 a 4) em `w` e o monitor vazio na barra principal.
 */
export interface OptionsCard {
  monitor: string;
  uid: string;
  id: string;
  w: number;
  h: number;
  config?: string;
  /** Atalhos do Painel que o widget pode abrir. */
  shortcuts?: ShortcutChoice[];
  /** `true` quando o painel foi aberto pela edição da área, onde o botão que a abre não faz sentido. */
  editing?: boolean;
  /** Aviso da última mudança, como a falta de espaço. */
  notice?: string;
}

/** Mudança devolvida à janela principal, que valida e grava. */
export type OptionsChange =
  | { kind: "config"; monitor: string; uid: string; config: string }
  | { kind: "size"; monitor: string; uid: string; w: number; h: number }
  | { kind: "remove"; monitor: string; uid: string }
  | { kind: "edit"; monitor: string; uid: string }
  | { kind: "task"; title: string }
  | { kind: "screen"; screen: string };

/** Ligação do painel com o resto do app. */
export interface OptionsBridge {
  feeds: Feeds;
  commit(change: OptionsChange): void;
  close(): void;
}

/** Controle devolvido por `mountOptionsPanel`. */
export interface OptionsPanel {
  /** Mostra um cartão. O mesmo cartão com a configuração nova não refaz o formulário em uso. @param card Cartão. */
  show(card: OptionsCard): void;
  /** `true` enquanto a pessoa está no navegador entrando em uma conta. */
  waiting(): boolean;
  /** Esvazia o painel e para as leituras, enquanto a janela espera escondida. */
  clear(): void;
}

/** Tempo para confirmar a remoção no segundo clique. */
const CONFIRM_FOR = 4_000;

/** Escolha da cidade do app: busca pelo nome ou localização aproximada pela internet. */
function cityBox(): HTMLElement {
  const box = make("div", "wo-fix");
  const form = make("form", "wo-line");
  const input = make("input", "gh-input");
  input.type = "text";
  input.maxLength = 64;
  input.placeholder = "Nome da cidade";
  input.setAttribute("aria-label", "Nome da cidade");
  const search = make("button", "gh-btn is-mint", "Buscar");
  search.type = "submit";
  const list = make("div", "wo-choices");
  const say = make("small", "wo-say");
  say.setAttribute("role", "status");
  /** Roda uma consulta com os botões travados. @param work Consulta. @param failed Frase se ela falhar. */
  const run = async (work: () => Promise<void>, failed: string): Promise<void> => {
    search.disabled = true;
    locate.disabled = true;
    try {
      await work();
    } catch {
      say.textContent = failed;
    } finally {
      search.disabled = false;
      locate.disabled = false;
    }
  };
  const locate = action("Usar a minha localização aproximada", "wo-link", () => void run(async () => {
    say.textContent = "Localizando…";
    const place = await locateWeatherPlace();
    list.replaceChildren();
    say.textContent = place ? `Cidade: ${place.name}.` : "Localizando pela internet. Aparece no widget em instantes.";
  }, "Não foi possível localizar. Busque pelo nome."));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (name.length < 2) {
      say.textContent = "Digite pelo menos duas letras.";
      return;
    }
    void run(async () => {
      say.textContent = "Buscando…";
      const reply = await invoke<{ kind: string; data: WeatherPlaceCandidate[] }>("top_notch_weather", { query: { action: "search", name } });
      const cities = reply.kind === "cities" && Array.isArray(reply.data) ? reply.data.slice(0, 5) : [];
      say.textContent = cities.length ? "Escolha a cidade." : "Nenhuma cidade com esse nome.";
      list.replaceChildren(...cities.map((city) => action([city.name, city.region, city.country].filter(Boolean).join(", "), "wo-choice", () => void run(async () => {
        const place = await chooseWeatherPlace(city);
        list.replaceChildren();
        input.value = "";
        say.textContent = `Pronto. Cidade: ${place?.name ?? city.name}.`;
      }, "Não foi possível trocar a cidade. Tente de novo."))));
    }, "A busca não respondeu. Tente de novo.");
  });
  form.append(input, search);
  box.append(form, list, locate, say);
  return box;
}

/** Campo para criar uma tarefa de hoje. @param commit Envio da mudança. */
function taskBox(commit: OptionsBridge["commit"]): HTMLElement {
  const box = make("div", "wo-fix");
  const form = make("form", "wo-line");
  const input = make("input", "gh-input");
  input.type = "text";
  input.maxLength = 120;
  input.placeholder = "Nova tarefa para hoje";
  input.setAttribute("aria-label", "Nova tarefa para hoje");
  const add = make("button", "gh-btn is-mint", "Adicionar");
  add.type = "submit";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    commit({ kind: "task", title });
    input.value = "";
    input.focus();
  });
  form.append(input, add);
  box.append(form);
  return box;
}

/** Caixa da agenda, a mesma da aba Conexões. */
function calendarBox(): HTMLElement {
  const box = make("div", "wo-fix");
  // O conteúdo é montado pelo próprio Tokibi; nomes de contas e calendários entram escapados.
  box.innerHTML = renderCalendarBox("Agenda");
  const inner = box.querySelector<HTMLElement>("[data-gh-wopt-calendars]");
  if (inner) bindCalendarBox(inner, () => undefined);
  return box;
}

/**
 * Lista da Prateleira ou das Pastas favoritas, com o botão que abre a janela de arquivos do Windows.
 * @param card Cartão mostrado.
 * @param tell Mostra um aviso no painel.
 */
function pathsBox(card: OptionsCard, tell: (text: string) => void): HTMLElement {
  const files = card.id === "shelf";
  const items = (files ? parseShelfConfig : parseFoldersConfig)(card.config).items;
  const box = make("div", "wo-fix");
  /** Pede a mudança ao Core, que confere e entrega à janela principal. @param command Comando. @param extra Argumentos. */
  const ask = async (command: string, extra: Record<string, unknown>): Promise<void> => {
    tell("");
    await invoke(command, { id: card.id, uid: card.uid, ...extra }).catch((error: unknown) => tell(typeof error === "string" ? error : "Não foi possível guardar."));
  };
  items.forEach((item, index) => {
    const row = make("div", "wo-path");
    const name = make("span", undefined, item.name);
    name.title = item.path;
    const drop = action("×", "wo-close", () => void ask("widget_paths_remove", { index }));
    drop.setAttribute("aria-label", `Tirar ${item.name}`);
    row.append(name, drop);
    box.append(row);
  });
  if (items.length < (files ? MAX_SHELF : MAX_FOLDERS)) {
    const pick = action(files ? "Escolher arquivos" : "Escolher pastas", items.length ? "gh-btn wo-wide" : "gh-btn is-mint wo-wide", () => {
      // A janela do Windows tira o foco do painel, que não pode se fechar por isso.
      pick.disabled = true;
      pick.dataset.setupBusy = "";
      void ask("widget_paths_pick", {}).finally(() => {
        pick.disabled = false;
        delete pick.dataset.setupBusy;
      });
    });
    box.append(pick);
  }
  return box;
}

const FIXES: Readonly<Record<GuideFix, (commit: OptionsBridge["commit"]) => HTMLElement>> = {
  city: cityBox, calendar: calendarBox, task: taskBox, github: () => serviceBox("github"), claude: () => serviceBox("claude"),
};

/**
 * Monta o painel de opções de um widget: a situação dele, o que falta e como resolver, a configuração, o tamanho e a remoção.
 * @param root Elemento que recebe o painel.
 * @param bridge Fontes de dados e envio das mudanças.
 */
export function mountOptionsPanel(root: HTMLElement, bridge: OptionsBridge): OptionsPanel {
  let card: OptionsCard | undefined;
  let stops: Array<() => void> = [];
  let fixShown = "";
  let confirming = 0;
  const panel = make("section", "wo-panel");
  panel.setAttribute("role", "dialog");
  const head = make("header", "wo-head");
  const title = make("strong");
  const about = make("small");
  const names = make("div");
  names.append(title, about);
  const shut = action("×", "wo-close", bridge.close);
  shut.setAttribute("aria-label", "Fechar");
  head.append(names, shut);
  const status = make("div", "wo-status");
  const manual = make("div");
  const fix = make("div");
  const config = make("div", "wo-config");
  const size = make("div", "wo-size");
  const notice = make("small", "wo-say");
  notice.setAttribute("role", "status");
  const foot = make("footer", "wo-foot");
  panel.append(head, status, manual, fix, config, size, notice, foot);
  panel.hidden = true;
  root.replaceChildren(panel);

  /** Desenha a situação e, se mudou, a caixa que resolve o que falta. */
  function drawGuide(): void {
    if (!card) return;
    const guide = widgetGuide(card.id, card.config, bridge.feeds);
    status.className = `wo-status is-${guide.tone}`;
    const text = make("p", undefined, guide.text);
    const { screen, action: open } = guide;
    const buttons: HTMLElement[] = [];
    if (open) buttons.push(action(open.label, "gh-btn is-mint", () => void openStep(open.step)));
    if (screen) buttons.push(action(screen.label, "gh-btn", () => bridge.commit({ kind: "screen", screen: screen.id })));
    status.replaceChildren(text, ...(guide.steps ? [stepList(guide.steps)] : []), ...buttons);
    // Enquanto um serviço espera a pessoa, a caixa dele fica, mesmo que a situação do widget mude.
    if (fix.querySelector("[data-setup-busy]") && guide.fix === undefined) return;
    // A caixa guarda o que está sendo digitado: só muda se o ajuste for outro.
    if (fixShown === (guide.fix ?? "")) return;
    fixShown = guide.fix ?? "";
    fix.replaceChildren(...(guide.fix ? [FIXES[guide.fix](bridge.commit)] : []));
  }

  /** Abre uma tela do Windows. @param step Passo do Core. */
  async function openStep(step: SetupStep): Promise<void> {
    await invoke("widget_setup_start", { step }).catch((error: unknown) => { notice.textContent = typeof error === "string" ? error : "Não foi possível abrir."; });
  }

  /** Desenha os tamanhos do catálogo. */
  function drawSizes(): void {
    if (!card) return;
    const { monitor, uid, id, w, h } = card;
    const bar = isBar(card);
    const sizes = bar ? (widgetById(id)?.barSizes ?? []).map((width) => ({ w: width as number, h: 1 })) : areaSizesOf(id);
    size.hidden = sizes.length < 2;
    if (size.hidden) return;
    const group = make("div", "wo-chips");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Tamanho");
    for (const item of sizes) {
      const chip = action(bar ? `${item.w}×` : `${item.w}×${item.h}`, "wo-chip", () => bridge.commit({ kind: "size", monitor, uid, w: item.w, h: item.h }));
      chip.setAttribute("aria-pressed", String(item.w === w && item.h === h));
      chip.setAttribute("aria-label", bar ? `Largura ${item.w} na barra` : `${item.w} por ${item.h} células`);
      group.append(chip);
    }
    size.replaceChildren(make("span", "wo-label", "Tamanho"), group);
  }

  /** Desenha o rodapé: editar a área ou a barra inteira e remover, com confirmação no segundo clique. */
  function drawFoot(): void {
    if (!card) return;
    const { monitor, uid } = card;
    window.clearTimeout(confirming);
    const remove = action("Remover", "gh-btn is-red", () => {
      if (remove.dataset.sure) {
        bridge.commit({ kind: "remove", monitor, uid });
        bridge.close();
        return;
      }
      remove.dataset.sure = "1";
      remove.textContent = "Remover mesmo?";
      confirming = window.setTimeout(() => {
        delete remove.dataset.sure;
        remove.textContent = "Remover";
      }, CONFIRM_FOR);
    });
    if (card.editing) {
      foot.replaceChildren(remove);
      return;
    }
    foot.replaceChildren(action(isBar(card) ? "Organizar a barra" : "Editar a área toda", "gh-btn", () => {
      bridge.commit({ kind: "edit", monitor, uid });
      bridge.close();
    }), remove);
  }

  return {
    show(next) {
      const same = card?.uid === next.uid && card.monitor === next.monitor;
      // As atualizações da janela principal não repetem a lista de atalhos.
      card = { ...next, shortcuts: next.shortcuts ?? (same ? card?.shortcuts : undefined) };
      panel.hidden = false;
      notice.textContent = next.notice ?? "";
      if (!same) {
        for (const stop of stops) stop();
        const definition = widgetById(next.id);
        title.textContent = definition?.name ?? next.id;
        const place = isBar(next) ? "Na barra: " : "Na área: ";
        const click = widgetClickLines(next.id).find((line) => line.startsWith(place))?.slice(place.length).replace(AREA_SETUP, "").replace(BAR_SETUP, "").trim() ?? "";
        about.textContent = click.startsWith("Só mostra") ? definition?.description ?? "" : click;
        panel.setAttribute("aria-label", `Opções de ${title.textContent}`);
        fixShown = "";
        fix.replaceChildren();
        // Texto do próprio Tokibi, já escapado.
        manual.innerHTML = renderDesktopManual(next.id, true);
        provideShortcutChoices(next.shortcuts ?? []);
        config.replaceChildren();
        const paths = next.id === "shelf" || next.id === "favs";
        config.hidden = !isConfigurable(next.id);
        if (!config.hidden && !paths) {
          fillConfigEditor(config, next.id, next.config, (value) => {
            if (card) card = { ...card, config: value };
            bridge.commit({ kind: "config", monitor: next.monitor, uid: next.uid, config: value });
            drawGuide();
          });
        }
        drawFoot();
        stops = guideFeeds(next.id).map((kind) => bridge.feeds.subscribe(kind, drawGuide));
        panel.scrollTop = 0;
      }
      // A lista muda pelo Core, então acompanha cada atualização do cartão.
      if (next.id === "shelf" || next.id === "favs") config.replaceChildren(pathsBox(card, (text) => { notice.textContent = text; }));
      drawSizes();
      drawGuide();
    },
    waiting: () => panel.querySelector("[data-gh-cal-cancel], [data-setup-busy]") !== null,
    clear() {
      window.clearTimeout(confirming);
      for (const stop of stops) stop();
      stops = [];
      card = undefined;
      fixShown = "";
      for (const part of [status, manual, fix, config, size, foot]) part.replaceChildren();
      notice.textContent = "";
      panel.hidden = true;
    },
  };
}
