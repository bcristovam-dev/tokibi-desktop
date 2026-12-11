import { diabreteSvg } from "./deck-art";
import { readPetsState } from "./pets-state";
import { MAX_LEVEL, xpToNext } from "./pets-progress";

/** Contexto que o módulo ESP32 Deck entrega às páginas de Companions. */
export interface CompanionContext {
  /** Nomes de projetos dos agentes vistos agora (para mostrar os chapéus reais). */
  projectNames: string[];
  /** Abre outra aba do app pelo nome da visão (ex.: "pets"). */
  openView: (viewId: string) => void;
}

/** Estados da simulação de cuidados (valem enquanto o app está aberto). */
const sim = { level: 12, idleHours: 0, eaten: 752_400_000 };

/** Estágios por nível, iguais aos do companion. */
const STAGES: [string, number][] = [["Ovo", 0], ["Filhote", 1], ["Pálido", 10], ["Moreno", 20], ["Roxo", 30], ["Vermelho", 40]];

/** Poses e rótulos da galeria. */
const POSES: [string, string][] = [
  ["run", "Executando"], ["think", "Pensando"], ["read", "Lendo"], ["bash", "Terminal"], ["web", "Na web"], ["plan", "Planejando"],
  ["compact", "Compactando"], ["wait", "Chamando você"], ["party", "Comemorando"], ["hungry", "Com fome"], ["err", "Erro"], ["idle", "Dormindo"],
];

/** Nomes de exemplo quando ainda não há agentes. */
const SAMPLE_PROJECTS = ["tokibi-desktop", "firmware-s3", "docs-site", "api-tests", "wallpaper-3d", "gadgets-hub"];

/** Cria um elemento com classe e texto. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Nível a partir dos tokens: choca aos 50k e cada nível pede 25% a mais.
 * @param tokens Tokens acumulados.
 */
export function levelOfTokens(tokens: number): number {
  let level = 0;
  while (tokens >= Math.ceil(50000 * Math.pow(1.25, level))) level++;
  return level;
}

/** Cartão com título, subtítulo e corpo.
 * @param title Título.
 * @param sub Linha de apoio.
 * @param body Conteúdo.
 */
function panel(title: string, sub: string, body: HTMLElement): HTMLElement {
  const box = el("section", "deck-panel");
  const head = el("div", "deck-panel-head");
  head.append(el("h3", "", title));
  if (sub) head.append(el("p", "", sub));
  box.append(head, body);
  return box;
}

/** Lista de frases curtas. */
function noteStack(lines: string[]): HTMLElement {
  const stack = el("div", "deck-stack");
  for (const line of lines) stack.append(el("span", "deck-note", line));
  return stack;
}

/** Peça (pet + legenda) da galeria. */
function tile(svg: string, label: string, small = "", className = ""): HTMLElement {
  const node = el("div", `deck-tile ${className}`.trim());
  const art = el("div", "deck-tile-art");
  art.innerHTML = svg;
  node.append(art, el("b", "", label));
  if (small) node.append(el("small", "", small));
  return node;
}

/** Corações e frase de cuidado a partir das horas paradas.
 * @param idleHours Horas sem trabalho.
 */
function careState(idleHours: number): { hearts: number; text: string; pose: string } {
  const hearts = Math.max(0, 4 - Math.floor(idleHours / 12));
  return { hearts, text: hearts === 0 ? "hibernando no gelo" : hearts < 3 ? "com fome" : "bem cuidado", pose: hearts === 0 ? "idle" : hearts < 3 ? "hungry" : "party" };
}

/** Texto "♥♥♡♡" com rótulo para leitores de tela. */
function heartsNode(count: number): HTMLElement {
  const node = el("span", "deck-hearts", "♥".repeat(count) + "♡".repeat(4 - count));
  node.setAttribute("aria-label", `${count} de 4 corações`);
  return node;
}

/** Evolução: ovo até o Diabrete vermelho, com simulador de tokens e de cuidados.
 * @param body Contêiner da página.
 */
function pageEvolucao(body: HTMLElement): void {
  const stage = el("div", "deck-hatch");
  const growButton = el("button", "deck-btn gold", "Ver crescer");
  growButton.type = "button";
  let timer = 0;

  /** Redesenha o palco da evolução com os tokens atuais. */
  function paintHatch(): void {
    const level = Math.min(45, levelOfTokens(sim.eaten));
    const current = [...STAGES].reverse().find(([, from]) => level >= from) ?? STAGES[0];
    stage.replaceChildren();
    const hero = el("div", "deck-hatch-hero");
    hero.innerHTML = diabreteSvg({ folder: "tokibi-desktop", level, pose: level ? "party" : "none" });
    const odo = el("div", "deck-odo");
    odo.setAttribute("aria-label", `${Math.floor(sim.eaten)} tokens`);
    for (const digit of String(Math.floor(sim.eaten)).padStart(9, "0")) odo.append(el("i", "", digit));
    const caption = el("div", "deck-note");
    caption.append(`tokens consumidos · `, el("b", "", current[0]), ` · nível ${level}`);
    const grid = el("div", "deck-tiles");
    for (const [name, from] of STAGES) {
      const locked = level < from;
      const sel = current[1] === from;
      const small = from ? `nível ${from}${from === 10 ? " · chapéu" : from === 20 ? " · aura" : ""}` : "choca aos 50k";
      grid.append(tile(diabreteSvg({ folder: "tokibi-desktop", level: from }), locked ? "???" : name, small, locked ? "locked" : sel ? "sel" : ""));
    }
    stage.append(hero, odo, caption, grid);
  }

  growButton.addEventListener("click", () => {
    window.clearInterval(timer);
    sim.eaten = 0;
    let step = 0;
    timer = window.setInterval(() => {
      step++;
      sim.eaten = step < 2 ? 0 : Math.round(30000 * Math.pow(1.17, step));
      if (!stage.isConnected || levelOfTokens(sim.eaten) >= 42) window.clearInterval(timer);
      if (stage.isConnected) paintHatch();
    }, 110);
  });
  paintHatch();

  const head = el("div", "deck-panel-top");
  const titleBox = el("div");
  titleBox.append(el("h3", "", "Você não escolhe o Diabrete, você cria"), el("p", "", "Todo agente começa como ovo e cresce com os tokens que já consome."));
  head.append(titleBox, growButton);
  const main = el("section", "deck-panel");
  main.append(head, stage);

  // Simulador de cuidados.
  const care = el("div", "deck-tile care");
  const levelLabel = el("span", "", String(sim.level));
  const idleLabel = el("span", "", String(sim.idleHours));
  function paintCare(): void {
    const state = careState(sim.idleHours);
    care.replaceChildren();
    const art = el("div", "deck-tile-art");
    art.innerHTML = diabreteSvg({ folder: "tokibi-desktop", level: sim.level, frozen: state.hearts === 0, pose: state.pose });
    care.append(art, heartsNode(state.hearts), el("small", "", state.text));
  }
  const range = (label: string, valueNode: HTMLElement, max: number, value: number, onInput: (n: number) => void): HTMLElement => {
    const field = el("label", "deck-field");
    const line = el("span");
    line.append(label + " · ", valueNode);
    field.append(line);
    const input = el("input");
    input.type = "range";
    input.min = "0";
    input.max = String(max);
    input.value = String(value);
    input.addEventListener("input", () => {
      onInput(Number(input.value));
      paintCare();
    });
    field.append(input);
    return field;
  };
  const careBody = el("div", "deck-stack");
  careBody.append(
    range("Nível", levelLabel, 45, sim.level, (n) => { sim.level = n; levelLabel.textContent = String(n); }),
    range("Horas parado", idleLabel, 60, sim.idleHours, (n) => { sim.idleHours = n; idleLabel.textContent = String(n); }),
    care,
  );
  paintCare();
  const rules = noteStack([
    "Choca aos 50k tokens; cada nível pede 25% a mais.",
    "−1 coração a cada 12 h sem trabalho; +1 a cada 20k tokens.",
    "Sem corações, hiberna no gelo até voltar a trabalhar.",
    "O Diabrete nunca gasta tokens por conta própria.",
  ]);
  const side = el("div", "deck-col");
  side.append(panel("Cuidados", "Simule nível e tempo parado", careBody), panel("Regras", "Como ele cresce e adoece", rules));
  const layout = el("div", "deck-two");
  layout.append(main, side);
  body.append(layout, el("p", "deck-note", "Hoje o nível dos barcos é fixo (12). Os tokens reais por agente entram numa próxima etapa."));
}

/** Poses e chapéus: guarda-roupa do Diabrete.
 * @param body Contêiner da página.
 * @param context Agentes atuais.
 */
function pageGuarda(body: HTMLElement, context: CompanionContext): void {
  const poses = el("div", "deck-tiles");
  for (const [pose, label] of POSES) poses.append(tile(diabreteSvg({ folder: "tokibi-desktop", pose }), label));
  const real = context.projectNames.length > 0;
  const names = real ? context.projectNames.slice(0, 12) : SAMPLE_PROJECTS;
  const hats = el("div", "deck-tiles");
  for (const name of names) hats.append(tile(diabreteSvg({ folder: name }), name));
  body.append(
    panel("Poses", "Mostram o que o agente está fazendo, sem ler texto", poses),
    panel("Chapéus por projeto", real ? "A mesma pasta usa sempre o mesmo chapéu (seus agentes agora)" : "A mesma pasta usa sempre o mesmo chapéu (exemplos; seus agentes aparecem aqui)", hats),
  );
}

/** Cuidar do pet: resumo do pet da aba Pets e como ele se liga aos agentes.
 * @param body Contêiner da página.
 * @param context Navegação.
 */
function pagePet(body: HTMLElement, context: CompanionContext): void {
  const state = readPetsState();
  const summary = el("div", "deck-stack");
  const form = state.level === 0 ? "Ovo" : (STAGES.filter(([, from]) => state.level >= from).pop() ?? STAGES[0])[0];
  const text = el("div", "deck-stack");
  text.append(el("b", "", `Pet da aba Pets · ${form} · nível ${state.level}`));
  if (state.level < MAX_LEVEL) {
    const need = xpToNext(state.level);
    const meter = el("span", "deck-meter");
    const fill = el("i");
    fill.style.width = `${Math.min(100, Math.round((100 * state.xp) / need))}%`;
    meter.append(fill);
    text.append(meter, el("span", "deck-note", `${state.xp} de ${need} XP para o próximo nível`));
  } else {
    text.append(el("span", "deck-note", "Nível máximo."));
  }
  const open = el("button", "deck-btn gold", "Abrir a aba Pets");
  open.type = "button";
  open.addEventListener("click", () => context.openView("pets"));
  summary.append(text, open);
  const link = noteStack([
    "Hoje: +25 XP por tarefa concluída de um agente e +1 XP a cada 10 min com o app aberto (valores provisórios).",
    "Moedas, comida e o aviso do pet na placa entram junto com a tela do pet no firmware.",
  ]);
  body.append(
    panel("Estado do pet", "XP real do app; a arte da Succubus fica só no seu PC", summary),
    panel("Ligado aos seus agentes", "O pet faz parte do deck, não é um jogo separado", link),
    el("p", "deck-note", "A tela do pet na placa (alimentar, brincar, dormir) é uma etapa do firmware, ainda não construída."),
  );
}

/**
 * Desenha uma página do grupo Companions.
 * @param tabId Aba: "pet", "evolucao" ou "guarda".
 * @param body Contêiner (já vazio).
 * @param context Dados e navegação.
 */
export function renderCompanionPage(tabId: string, body: HTMLElement, context: CompanionContext): void {
  if (tabId === "evolucao") pageEvolucao(body);
  else if (tabId === "guarda") pageGuarda(body, context);
  else pagePet(body, context);
}
