import { allowsMotion } from "../interface-motion";
import { PET_CLIPS, PET_LEVELS, STAGE_SIZE } from "./pets-catalog";
import { MAX_LEVEL, formIndexForLevel, nextEvolutionLevel, xpToNext } from "./pets-progress";
import { PETS_XP_EVENT, awardPetXp, desktopPetFormIndex, importLegacyTaskbarProgress, readPetsState, writePetsState, type PetsState } from "./pets-state";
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
 * barra de nível e XP, lista de evoluções e ferramentas de teste recolhíveis.
 * @param announce Anuncia mudanças para a região viva do app (leitores de tela).
 * @returns Controle para ativar/pausar a aba.
 */
export function setupPetsModule(announce: (message: string) => void): PetsModuleController {
  const panel = document.querySelector<HTMLElement>("#pets-module-panel");
  if (!panel) return { setActive: () => {} };
  importLegacyTaskbarProgress();
  let state: PetsState = readPetsState();
  let active = false;
  let stage: PetStage | null = null;
  let frameHandle = 0;
  let lastTime = 0;
  let loading = false;
  /** Forma a mostrar quando a cena de nascimento terminar (quando um único ganho de XP passa do nível 1). */
  let pendingForm: number | null = null;

  const stageCard = el("section", "surface pets-card pets-stage-card");
  const stageHeading = el("header", "pets-stage-heading");
  const stageTitle = el("h2", "", "Succubus");
  stageTitle.id = "desktop-pet-heading";
  stageCard.setAttribute("aria-labelledby", stageTitle.id);
  const portrait = el("div", "pets-portrait");
  const canvas = el("canvas", "pets-canvas");
  canvas.width = STAGE_SIZE;
  canvas.height = STAGE_SIZE;
  canvas.setAttribute("role", "img");
  const status = el("p", "pets-status");
  status.setAttribute("aria-live", "polite");
  stageHeading.append(stageTitle, status);
  portrait.append(canvas);
  const progress = el("div", "pets-progress");
  const progressLabel = el("div", "pets-progress-label");
  const xpTrack = el("div", "pets-xp");
  xpTrack.setAttribute("role", "progressbar");
  xpTrack.setAttribute("aria-label", "Progresso de XP");
  const xpFill = el("span", "pets-xp-fill");
  xpTrack.append(xpFill);
  const xpLabel = el("span", "pets-xp-label");
  progressLabel.append(el("strong", "", "Progresso"), xpLabel);
  progress.append(progressLabel, xpTrack);
  stageCard.append(stageHeading, portrait, progress);

  const progressControls = el("div", "pets-controls");
  const addXpButton = button("+ XP (50)");
  const addLevelButton = button("+ 1 nível");
  const evolveButton = button("Próxima evolução", "pets-button-primary");
  const backButton = button("Voltar ao ovo");
  progressControls.append(addXpButton, addLevelButton, evolveButton, backButton);
  const jumpControls = el("div", "pets-jump-controls");
  const jumpLabel = el("label", "", "Ir para uma forma");
  jumpLabel.htmlFor = "pets-test-level";
  const jumpSelect = el("select", "pets-test-select");
  jumpSelect.id = jumpLabel.htmlFor;
  const jumpButton = button("Aplicar");
  jumpButton.addEventListener("click", () => jumpToLevel(Number(jumpSelect.value)));
  const jumpActions = el("div", "pets-controls");
  jumpActions.append(jumpSelect, jumpButton);
  jumpControls.append(jumpLabel, jumpActions);

  const motionControls = el("section", "pets-tool-group");
  const flipButton = button("Virar para a direita");
  flipButton.setAttribute("aria-pressed", "false");
  const clipRow = el("div", "pets-chips");
  clipRow.setAttribute("role", "group");
  clipRow.setAttribute("aria-label", "Animações");
  const motionEmpty = el("p", "pets-note", "As animações de teste ficam disponíveis depois que o ovo nasce.");
  motionControls.append(el("h3", "", "Animações"), motionEmpty, flipButton, clipRow);

  const tools = el("details", "surface pets-tools");
  const toolBody = el("div", "pets-tool-body");
  const progressTests = el("section", "pets-tool-group");
  progressTests.append(el("h3", "", "Progresso salvo"),
    el("p", "pets-note", "Estes testes alteram o nível e o XP do Pet do Desktop."), progressControls, jumpControls);
  toolBody.append(progressTests, motionControls);
  tools.append(el("summary", "", "Ferramentas de teste"), toolBody);

  const levelsCard = el("section", "surface pets-card");
  const levelsTitle = el("h3", "", "Evoluções");
  levelsTitle.id = "desktop-pet-evolutions";
  levelsCard.setAttribute("aria-labelledby", levelsTitle.id);
  const levelHeading = el("header", "pets-stage-heading");
  const followLevel = button("Seguir evolução");
  followLevel.addEventListener("click", () => chooseAppearance(null));
  levelHeading.append(levelsTitle, followLevel);
  const levelList = el("ul", "pets-levels");
  // Os cartões selecionam a aparência. O seletor de testes reutiliza as mesmas etapas para ir a um nível.
  const levelEntries = [{ level: 0, name: "Ovo" }, ...PET_LEVELS].map(({ level, name }) => {
    const item = el("li");
    const choice = level > 0 ? el("button", "pets-level") : undefined;
    const card = choice ?? el("div", "pets-level");
    card.append(el("span", "pets-level-label", `Nível ${level}`), el("strong", "", name));
    if (choice) {
      choice.type = "button";
      choice.addEventListener("click", () => chooseAppearance(level));
    }
    item.append(card);
    levelList.append(item);
    const option = el("option", "", `Nível ${level} · ${name}`);
    option.value = String(level);
    jumpSelect.append(option);
    return { choice, card };
  });
  const notes = el("div", "pets-notes");
  notes.append(
    el("p", "pets-note", "Ganhe 25 XP por tarefa concluída do agente e 1 XP a cada 10 minutos de uso."),
    el("p", "pets-note", "Arte: Succubus (GandalfHardcore) e efeitos Bloodmoon Grimoire (NogitsuneGurl)."),
  );
  levelsCard.append(levelHeading,
    el("p", "pets-note", "Escolha qualquer forma para exibir no Painel e na barra. A escolha preserva seu nível e XP."),
    levelList, notes);
  const layout = el("div", "pets-layout");
  layout.append(stageCard, levelsCard, tools);
  panel.append(layout);

  /** Fração do XP do ovo (nível 0) usada nos sinais do coração. */
  function eggFraction(): number {
    return state.level === 0 ? state.xp / xpToNext(0) : 0;
  }

  /** Atualiza textos, botões e destaque de nível conforme o estado atual.
   * @param info Fase do palco, quando o renderer já está disponível.
   */
  function refresh(info?: PetStageInfo): void {
    const formIndex = desktopPetFormIndex(state);
    const phase = info?.phase ?? (formIndex >= 0 ? "forma" : "ovo");
    const scene = phase === "flash" || phase === "burst" || phase === "caixao" || phase === "evolucao";
    const maxed = state.level >= MAX_LEVEL;
    const need = maxed ? 0 : xpToNext(state.level);
    const percent = maxed ? 100 : Math.round((state.xp / need) * 100);
    xpFill.style.width = `${percent}%`;
    xpTrack.setAttribute("aria-valuenow", String(percent));
    xpLabel.textContent = maxed ? "Nível máximo" : `${state.xp} / ${need} XP`;
    xpTrack.setAttribute("aria-valuetext", xpLabel.textContent);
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
    backButton.disabled = scene || (state.level === 0 && state.xp === 0);
    const nextLevel = nextEvolutionLevel(state.level);
    evolveButton.title = nextLevel === null ? "Já está na última forma" : `Sobe até o nível ${nextLevel} e toca a cena de evolução`;
    motionEmpty.hidden = phase === "forma";
    flipButton.hidden = phase !== "forma";
    clipRow.hidden = phase !== "forma";
    // Marca a forma em exibição para leitura visual e por tecnologia assistiva.
    followLevel.setAttribute("aria-pressed", String(state.appearanceLevel === null));
    levelEntries.forEach(({ choice, card }, index) => {
      const current = (phase === "ovo" && index === 0) || (phase === "forma" && index === formIndex + 1);
      if (current) card.setAttribute("aria-current", "step");
      else card.removeAttribute("aria-current");
      choice?.setAttribute("aria-pressed", String(state.appearanceLevel !== null && current));
    });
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

  /** Aplica a aparência às duas superfícies e encerra cenas em andamento, preservando o progresso.
   * @param level Nível de referência da forma escolhida, ou `null` para seguir a evolução atual.
   */
  function chooseAppearance(level: number | null): void {
    if (state.appearanceLevel === level) return;
    state.appearanceLevel = level;
    state.seenLevel = state.level;
    pendingForm = null;
    const form = desktopPetFormIndex(state);
    if (form < 0) {
      stage?.setXp(eggFraction());
      stage?.resetEgg();
    } else {
      stage?.showForm(form);
    }
    writePetsState(state);
    refresh(stage?.info());
    draw();
    wake();
  }

  /** Atalho de teste: vai direto para um nível, sem cena.
   * @param level Nível de destino (0 volta ao ovo).
   */
  function jumpToLevel(level: number): void {
    state.level = level;
    state.xp = 0;
    state.seenLevel = level;
    state.appearanceLevel = null;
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
    if (state.appearanceLevel !== null || shownForm === nowForm) {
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
    state.appearanceLevel = null;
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
      if (state.seenLevel > 0 || state.appearanceLevel !== null) {
        stage.showForm(state.appearanceLevel === null ? formIndexForLevel(state.seenLevel) : desktopPetFormIndex(state));
      }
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
