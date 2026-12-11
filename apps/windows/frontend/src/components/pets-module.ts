import { allowsMotion } from "../interface-motion";
import { PET_CLIPS, PET_LEVELS, STAGE_SIZE } from "./pets-catalog";
import { MAX_LEVEL, formIndexForLevel, nextEvolutionLevel, xpToNext } from "./pets-progress";
import { PETS_XP_EVENT, awardPetXp, readPetsState, writePetsState, type PetsState } from "./pets-state";
import { PetStage, loadPetAssets, type PetAssets, type PetStageInfo } from "./pets-stage";

/** Controle devolvido ao `main.ts` para pausar o desenho quando a aba Pets não está visível. */
export interface PetsModuleController {
  /** Informa se a aba Pets está ativa; fora dela o laço de animação fica parado. */
  setActive(active: boolean): void;
}

/** XP somado por clique em "+ XP" nas ferramentas de teste. */
const XP_STEP = 50;

/** Cria um elemento com classe e texto.
 * @param tag Nome da tag.
 * @param className Classes CSS (pode ser vazio).
 * @param text Texto simples opcional.
 */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Cria um botão do módulo.
 * @param label Texto do botão.
 * @param className Classes extras.
 */
function button(label: string, className = ""): HTMLButtonElement {
  const node = el("button", `pets-button ${className}`.trim(), label);
  node.type = "button";
  return node;
}

/**
 * Monta a aba Pets dentro de `#pets-module-panel`: palco da Succubus com o ciclo do ovo, as evoluções,
 * barra de nível e XP, animações e a lista de níveis. O XP é simulado até o app ter a fonte real de XP.
 * @param announce Anuncia mudanças para a região viva do app (leitores de tela).
 * @returns Controle para ativar/pausar a aba.
 */
export function setupPetsModule(announce: (message: string) => void): PetsModuleController {
  const panel = document.querySelector<HTMLElement>("#pets-module-panel");
  if (!panel) return { setActive: () => {} };
  let state: PetsState = readPetsState();
  let active = false;
  let stage: PetStage | null = null;
  let frameHandle = 0;
  let lastTime = 0;
  let loading = false;
  /** Forma a mostrar quando a cena de nascimento terminar (quando um único ganho de XP passa do nível 1). */
  let pendingForm: number | null = null;

  const stageCard = el("section", "surface pets-card");
  const canvas = el("canvas", "pets-canvas");
  canvas.width = STAGE_SIZE;
  canvas.height = STAGE_SIZE;
  canvas.setAttribute("role", "img");
  const status = el("p", "pets-status");
  status.setAttribute("aria-live", "polite");
  const xpTrack = el("div", "pets-xp");
  const xpFill = el("span", "pets-xp-fill");
  xpTrack.append(xpFill);
  const xpLabel = el("span", "pets-xp-label");
  const progressControls = el("div", "pets-controls");
  const addXpButton = button("+ XP (50)");
  const addLevelButton = button("+ 1 nível");
  const evolveButton = button("Próxima evolução (teste)", "pets-button-primary");
  progressControls.append(addXpButton, addLevelButton, evolveButton);
  const formControls = el("div", "pets-controls");
  const backButton = button("Voltar ao ovo");
  const flipButton = button("Virar para a direita");
  flipButton.setAttribute("aria-pressed", "false");
  formControls.append(backButton, flipButton);
  const clipRow = el("div", "pets-chips");
  clipRow.setAttribute("role", "group");
  clipRow.setAttribute("aria-label", "Animações");
  const note = el("p", "pets-note", "XP real: +25 por tarefa concluída do agente e +1 a cada 10 min com o app aberto (valores provisórios). As auras entram numa próxima etapa.");
  const testLabel = el("p", "pets-note", "Ferramentas de teste:");
  stageCard.append(el("h3", "", "Succubus"), canvas, status, xpTrack, xpLabel, testLabel, progressControls, formControls, clipRow, note);

  const levelsCard = el("section", "surface pets-card");
  levelsCard.append(el("h3", "", "Níveis e formas"));
  const levelList = el("div", "pets-levels");
  const levelButtons: HTMLButtonElement[] = [];
  const eggButton = el("button", "pets-level");
  eggButton.type = "button";
  eggButton.title = "Atalho de teste: volta ao ovo, sem cena";
  eggButton.append(el("strong", "", "Nível 0"), el("span", "", "Ovo (coração pulsante)"));
  eggButton.addEventListener("click", () => jumpToLevel(0));
  levelList.append(eggButton);
  PET_LEVELS.forEach((entry) => {
    const levelButton = el("button", "pets-level");
    levelButton.type = "button";
    levelButton.title = "Atalho de teste: vai direto para este nível, sem cena";
    levelButton.append(el("strong", "", `Nível ${entry.level}`), el("span", "", entry.name));
    levelButton.addEventListener("click", () => jumpToLevel(entry.level));
    levelButtons.push(levelButton);
    levelList.append(levelButton);
  });
  levelsCard.append(levelList, el("p", "pets-note", "Arte: Succubus (GandalfHardcore) e efeitos Bloodmoon Grimoire (NogitsuneGurl)."));

  const heading = el("div", "viewport-heading module-page-heading");
  const headingText = el("div");
  headingText.append(el("h2", "", "Pets"), el("p", "", "Veja como o companheiro vai aparecer dentro do Tokibi Desktop."));
  heading.append(headingText, el("span", "state-pill state-pill-active", "XP: agente e tempo de uso"));
  const layout = el("div", "pets-layout");
  layout.append(stageCard, levelsCard);
  panel.append(heading, layout);

  /** Fração do XP do ovo (nível 0) usada nos sinais do coração. */
  function eggFraction(): number {
    return state.level === 0 ? state.xp / xpToNext(0) : 0;
  }

  /** Atualiza textos, botões e destaque de nível conforme o estado atual. */
  function refresh(info?: PetStageInfo): void {
    const formIndex = formIndexForLevel(state.level);
    const phase = info?.phase ?? (state.level > 0 ? "forma" : "ovo");
    const scene = phase === "flash" || phase === "burst" || phase === "caixao" || phase === "evolucao";
    const maxed = state.level >= MAX_LEVEL;
    const need = maxed ? 0 : xpToNext(state.level);
    xpFill.style.width = `${maxed ? 100 : Math.round((state.xp / need) * 100)}%`;
    xpLabel.textContent = maxed ? `Nível ${MAX_LEVEL} (máximo)` : `${state.level === 0 ? "Ovo" : `Nível ${state.level}`} · XP ${state.xp}/${need}`;
    const name = PET_LEVELS[formIndex]?.name ?? "";
    const signs = ["calmo", "agitado", "prestes a nascer"][info?.eggSigns ?? (eggFraction() < 1 / 3 ? 0 : eggFraction() < 2 / 3 ? 1 : 2)];
    let text = "";
    if (phase === "ovo") text = `Ovo ${signs}`;
    else if (phase === "forma") text = `${name} · nível ${state.level}`;
    else if (phase === "evolucao") text = `Evoluindo para ${name}…`;
    else text = "Nascendo…";
    status.textContent = text;
    canvas.setAttribute("aria-label", `Succubus: ${text}`);
    addXpButton.disabled = scene || maxed;
    addLevelButton.disabled = scene || maxed;
    evolveButton.disabled = scene || state.level === 0 || nextEvolutionLevel(state.level) === null;
    const nextLevel = nextEvolutionLevel(state.level);
    evolveButton.title = nextLevel === null ? "Já está na última forma" : `Sobe até o nível ${nextLevel} e toca a cena de evolução`;
    formControls.hidden = phase !== "forma";
    clipRow.hidden = phase !== "forma";
    levelButtons.forEach((levelButton, index) => levelButton.classList.toggle("is-active", phase === "forma" && index === formIndex));
    eggButton.classList.toggle("is-active", phase === "ovo");
    flipButton.setAttribute("aria-pressed", String(state.flip));
  }

  /** Monta os botões de animação conforme a forma atual (a humana não tem todas). */
  function buildClips(): void {
    clipRow.replaceChildren();
    // Um botão por animação disponível na forma atual; o ativo fica marcado.
    for (const clip of PET_CLIPS) {
      if (stage && !stage.hasClip(clip)) continue;
      const chip = el("button", "pets-chip", clip.label);
      chip.type = "button";
      chip.classList.toggle("is-active", clip.id === state.clip);
      chip.addEventListener("click", () => {
        state.clip = clip.id;
        stage?.setClip(clip.id);
        writePetsState(state);
        buildClips();
        draw();
      });
      clipRow.append(chip);
    }
  }

  /** Garante que a animação salva existe na forma mostrada; senão volta para Parada. */
  function validateClip(): void {
    const ok = stage !== null && PET_CLIPS.some((clip) => clip.id === state.clip && stage?.hasClip(clip));
    if (!ok) state.clip = "parado";
    stage?.setClip(state.clip);
  }

  /** Atalho de teste: vai direto para um nível, sem cena.
   * @param level Nível de destino (0 volta ao ovo).
   */
  function jumpToLevel(level: number): void {
    state.level = level;
    state.xp = 0;
    state.seenLevel = level;
    pendingForm = null;
    if (stage) {
      stage.setXp(eggFraction());
      if (level === 0) stage.resetEgg();
      else {
        stage.showForm(formIndexForLevel(level));
        validateClip();
      }
    }
    writePetsState(state);
    buildClips();
    refresh(stage?.info());
    announce(level === 0 ? "Pet voltou a ser um ovo." : `Pet no nível ${level}: ${PET_LEVELS[formIndexForLevel(level)]?.name ?? ""}.`);
    draw();
    wake();
  }

  /** Soma XP pelo mesmo caminho das fontes reais; a cena (se houver) toca em `reconcile`, chamado pelo evento.
   * @param amount XP a somar.
   */
  function gainXp(amount: number): void {
    awardPetXp(amount);
  }

  /**
   * Alinha o palco com o estado salvo: toca o nascimento ou a evolução que ainda não foi mostrada
   * (o XP pode ter chegado com a aba fechada) e atualiza a interface. Não faz nada sem palco, com a aba
   * inativa ou durante uma cena; ao fim da cena `onPhase` chama de novo.
   */
  function reconcile(): void {
    if (!stage || !active) {
      refresh();
      return;
    }
    const info = stage.info();
    if (info.phase === "flash" || info.phase === "burst" || info.phase === "caixao" || info.phase === "evolucao") {
      refresh(info);
      return;
    }
    const shownForm = formIndexForLevel(state.seenLevel);
    const nowForm = formIndexForLevel(state.level);
    // Marca como mostrado antes de mexer no palco, pois as chamadas abaixo disparam `onPhase`.
    state.seenLevel = state.level;
    writePetsState(state);
    stage.setXp(eggFraction());
    if (shownForm === nowForm) {
      refresh(stage.info());
      draw();
      wake();
      return;
    }
    if (shownForm === -1) {
      // O ovo chegou ao XP cheio: toca o nascimento e, se o ganho foi grande, vai para a forma certa depois.
      pendingForm = nowForm > 0 ? nowForm : null;
      stage.hatch();
      announce("O ovo está nascendo.");
    } else {
      const name = PET_LEVELS[nowForm]?.name ?? "";
      // Com movimento reduzido a troca é direta; senão toca a cena de evolução aprovada pelo Bryan.
      if (!allowsMotion()) {
        stage.showForm(nowForm);
        announce(`Pet: ${name}.`);
      } else {
        // Se o ganho pulou formas, mostra a anterior à nova sem cena e toca só a última evolução.
        stage.showForm(nowForm - shownForm > 1 ? nowForm - 1 : shownForm);
        stage.evolve();
        announce(`Evoluindo para ${name}.`);
      }
    }
    refresh(stage.info());
    draw();
    wake();
  }

  addXpButton.addEventListener("click", () => gainXp(XP_STEP));
  addLevelButton.addEventListener("click", () => gainXp(xpToNext(state.level) - state.xp));
  evolveButton.addEventListener("click", () => {
    const target = nextEvolutionLevel(state.level);
    if (target === null) return;
    // Posiciona o pet 1 XP antes da evolução e soma esse XP, para passar pelo mesmo caminho do jogo real.
    state.level = target - 1;
    state.xp = xpToNext(target - 1) - 1;
    state.seenLevel = state.level;
    writePetsState(state);
    stage?.showForm(formIndexForLevel(state.level));
    gainXp(1);
  });
  backButton.addEventListener("click", () => jumpToLevel(0));
  flipButton.addEventListener("click", () => {
    state.flip = !state.flip;
    stage?.setFlip(state.flip);
    writePetsState(state);
    refresh(stage?.info());
    draw();
  });

  /** Desenha um quadro estático (usado ao trocar de estado). */
  function draw(): void {
    stage?.draw();
  }

  /** Um passo do laço de animação; para sozinho quando a aba some ou o movimento é reduzido. */
  function loop(time: number): void {
    frameHandle = 0;
    if (!stage || !active || document.hidden) return;
    const dt = Math.min(100, lastTime ? time - lastTime : 16);
    lastTime = time;
    stage.tick(dt);
    stage.draw();
    const info = stage.info();
    // Cenas disparadas pelo usuário (nascer e evoluir) tocam mesmo com movimento reduzido; o resto do movimento para.
    const scene = info.phase === "flash" || info.phase === "burst" || info.phase === "caixao" || info.phase === "evolucao";
    if (allowsMotion() || scene) frameHandle = requestAnimationFrame(loop);
  }

  /** Reinicia o laço se ele estiver parado. */
  function wake(): void {
    if (!stage || !active || frameHandle) return;
    lastTime = 0;
    frameHandle = requestAnimationFrame(loop);
  }

  /** Reage a mudanças de fase do palco: atualiza a interface e conclui um nascimento pendente.
   * @param info Estado do palco depois da mudança.
   */
  function onPhase(info: PetStageInfo): void {
    if (info.phase === "forma") {
      if (pendingForm !== null && stage) {
        const target = pendingForm;
        pendingForm = null;
        stage.showForm(target);
        return;
      }
      validateClip();
      buildClips();
      refresh(info);
      // XP que chegou durante a cena (ou com a aba fechada) pode ter outra cena pendente.
      if (formIndexForLevel(state.seenLevel) !== formIndexForLevel(state.level)) reconcile();
      return;
    }
    refresh(info);
  }

  /** Carrega as imagens uma vez e cria o palco. */
  async function init(): Promise<void> {
    if (loading || stage) return;
    loading = true;
    status.textContent = "Carregando a Succubus…";
    try {
      const assets: PetAssets = await loadPetAssets();
      stage = new PetStage(canvas, assets, onPhase);
      stage.setFlip(state.flip);
      // O palco começa na forma que o usuário viu por último; o que mudou desde então toca em `reconcile`.
      if (state.seenLevel > 0) stage.showForm(formIndexForLevel(state.seenLevel));
      validateClip();
      buildClips();
      reconcile();
    } catch {
      status.textContent = "Não foi possível carregar a arte da Succubus. Reinstale o app ou verifique a pasta pets.";
      loading = false;
    }
  }

  refresh();
  // XP vindo de fora (agente e tempo de uso) muda o estado salvo; relê e mostra a cena pendente.
  window.addEventListener(PETS_XP_EVENT, () => {
    state = readPetsState();
    reconcile();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  return {
    setActive(next: boolean): void {
      active = next;
      if (!next) {
        if (frameHandle) cancelAnimationFrame(frameHandle);
        frameHandle = 0;
        return;
      }
      state = readPetsState();
      if (!stage) void init();
      else reconcile();
    },
  };
}
