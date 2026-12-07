import { animate, stagger } from "motion";

/** Assinatura mínima dos controladores retornados por `animate()` em `motion` v14. */
interface PlaybackHandle {
  stop: () => void;
  finished?: Promise<unknown>;
}

/** Opções para revelação escalonada de um painel de módulo recém-ativado. */
export interface PanelRevealOptions {
  /** Barra ou cabeçalho principal animado suavemente no eixo vertical. */
  header?: HTMLElement | null;
  /** Lista ordenada de cartões/células Bento que entram em cascata controlada. */
  blocks: Array<HTMLElement | null | undefined>;
}

/** Opções de controle para modais OLED (`backdrop` + card interno). */
export interface DialogMotionOptions {
  /** Camada de fundo escura que recebe `[hidden]` ao encerrar. */
  backdrop: HTMLElement;
  /** Superfície interna do diálogo animada com mola leve. */
  dialog: HTMLElement | null;
  /** Define se o modal está abrindo (`true`) ou fechando (`false`). */
  open: boolean;
  /** Desabilita temporariamente a transição executando troca instantânea no DOM. */
  instant?: boolean;
  /** Callback executado apenas quando a abertura ou fechamento concluir no DOM. */
  onClosed?: () => void;
}

/** Opções de controle para menus/popovers colapsáveis (`hidden` no contêiner). */
export interface PopoverMotionOptions {
  /** Painel sobreposto animado verticalmente ao abrir e fechar. */
  panel: HTMLElement | null;
  /** Estado alvo visível (`true`) ou recolhido (`false`). */
  open: boolean;
  /** Força aplicação imediata sem quadros intermediários. */
  instant?: boolean;
  /** Callback disparado após concluir o fechamento quando `open === false`. */
  onClosed?: () => void;
}

/** Controlador reutilizável de micro-animações Motion.dev para os módulos do Tokibi. */
export interface TokibiMotionController {
  /** Retorna `true` quando o SO solicita movimento reduzido ou não há Web Animations API (JSDOM). */
  shouldReduceMotion: () => boolean;
  /** Cancela uma trilha nomeada em execução evitando sobreposição entre cliques rápidos. */
  stopKey: (key: string) => void;
  /** Interrompe todas as animações ativas deste controlador (ex.: ao ocultar o módulo). */
  cancelAll: () => void;
  /** Anima a entrada escalonada de cabeçalho e blocos principais de um módulo. */
  animatePanelReveal: (options: PanelRevealOptions) => void;
  /** Anima a troca de sub-aba ou seção interna e seus cartões filhos. */
  animateSubviewReveal: (container: HTMLElement | null, staggerSelector?: string) => void;
  /** Anima abertura e fechamento seguro de modais OLED com guarda de revisão. */
  animateDialog: (options: DialogMotionOptions) => void;
  /** Anima abertura e fechamento de painéis/popovers auxiliares sem deslocar layout. */
  animatePopover: (options: PopoverMotionOptions) => void;
  /** Aplica pulso tátil breve em ações, botões, anéis de timer ou cartões atualizados. */
  animatePulse: (target: HTMLElement | null, opts?: { key?: string; scalePeak?: number; duration?: number }) => void;
  /** Destaca com micro-mola uma aba recém-selecionada no menu principal ou sub-barra. */
  animateTabHighlight: (tab: HTMLElement | null, opts?: { key?: string }) => void;
}

const MAX_STAGGER_ITEMS = 16;

/** Remove `opacity` e `transform` inline residuais após encerrar o tween para não competir com CSS `:hover`.
 * @param elements Nós DOM que receberam estilos temporários de transição.
 */
function clearMotionInlineStyles(elements: Array<HTMLElement | null | undefined>): void {
  // Percorre os nós limpos garantindo restauração da cascata CSS original mesmo após cancelamentos.
  for (const el of elements) {
    if (!el) continue;
    el.style.removeProperty("opacity");
    el.style.removeProperty("transform");
  }
}

/** Verifica se o ambiente atual suporta animações WAAPI e se o usuário não pediu redução de movimento.
 * @returns `true` para pular tweens mantendo resposta síncrona em JSDOM ou acessibilidade `reduce`.
 */
export function isTokibiMotionReduced(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  if (typeof Element === "undefined" || typeof Element.prototype.animate !== "function") {
    return true;
  }
  return false;
}

/** Cria um controlador Motion.dev isolado por namespace de módulo com cancelamento e limpeza segura.
 * @param namespace Prefixo único do módulo dono das trilhas (ex.: `"focus"`, `"devpanel"`, `"routines"`).
 * @returns Instância fechada de `TokibiMotionController` para o ciclo de vida da tela.
 */
export function createTokibiMotionController(namespace: string): TokibiMotionController {
  const active = new Map<string, PlaybackHandle>();
  const revisionTokens = new WeakMap<HTMLElement, number>();
  let nextRevision = 0;

  /** Incrementa e registra um token de revisão monotônico vinculado a um elemento DOM.
   * @param node Elemento dono da sequência assíncrona atual.
   * @returns Número inteiro positivo válido apenas enquanto outra animação não substituir `node`.
   */
  function bumpRevision(node: HTMLElement): number {
    nextRevision += 1;
    revisionTokens.set(node, nextRevision);
    return nextRevision;
  }

  /** Para e descarta uma animação ativa identificada pela chave lógica relativa ao `namespace`.
   * @param key Identificador da faixa sem precisar repetir o prefixo do módulo.
   */
  function stopKey(key: string): void {
    const scoped = `${namespace}:${key}`;
    const prev = active.get(scoped);
    if (!prev) return;
    try {
      prev.stop();
    } catch {
      // Ignora erro caso o nó alvo já tenha sido desmontado pelo navegador.
    }
    active.delete(scoped);
  }

  /** Registra o controlador de reprodução sob `namespace:key`, interrompendo eventual execução anterior.
   * @param key Chave lógica da animação dentro do controlador.
   * @param playback Retorno de `animate()` em `motion`.
   */
  function track(key: string, playback: unknown): void {
    stopKey(key);
    if (playback && typeof (playback as PlaybackHandle).stop === "function") {
      active.set(`${namespace}:${key}`, playback as PlaybackHandle);
    }
  }

  /** Limpa imediatamente e novamente no próximo quadro para remover estilos tardios do ciclo `postRender` do Motion.
   * @param elements Nós DOM cujas propriedades temporárias devem voltar ao CSS do tema.
   * @param isCurrent Predicado baseado no token de revisão para evitar limpar uma animação mais nova.
   */
  function scheduleMotionCleanup(
    elements: Array<HTMLElement | null | undefined>,
    isCurrent: () => boolean,
  ): void {
    if (!isCurrent()) return;
    clearMotionInlineStyles(elements);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        if (isCurrent()) {
          clearMotionInlineStyles(elements);
        }
      });
    }
  }

  /** Encerra todas as trilhas registradas neste controlador de módulo ao desativar ou reiniciar a vista. */
  function cancelAll(): void {
    // Copia as chaves antes de iterar para remover com segurança todas as trilhas ativas.
    for (const fullKey of Array.from(active.keys())) {
      const handle = active.get(fullKey);
      active.delete(fullKey);
      if (!handle) continue;
      try {
        handle.stop();
      } catch {
        // Elemento possivelmente substituído entre renders; segue limpando demais trilhas.
      }
    }
  }

  return {
    shouldReduceMotion: isTokibiMotionReduced,
    stopKey,
    cancelAll,

    animatePanelReveal({ header, blocks }) {
      const cleanBlocks = blocks.filter((el): el is HTMLElement => Boolean(el)).slice(0, MAX_STAGGER_ITEMS);
      stopKey("reveal-header");
      stopKey("reveal-blocks");

      if (isTokibiMotionReduced()) {
        clearMotionInlineStyles([header, ...cleanBlocks]);
        return;
      }

      if (header) {
        const rev = bumpRevision(header);
        const hAnim = animate(
          header,
          { opacity: [0, 1], transform: ["translateY(-6px)", "translateY(0px)"] },
          { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
        );
        track("reveal-header", hAnim);
        void Promise.resolve((hAnim as PlaybackHandle).finished)
          .then(() => {
            scheduleMotionCleanup([header], () => revisionTokens.get(header) === rev);
          })
          .catch(() => {});
      }

      if (cleanBlocks.length > 0) {
        const blocksAnchor = cleanBlocks[0];
        const blocksRev = bumpRevision(blocksAnchor);
        const bAnim = animate(
          cleanBlocks,
          { opacity: [0, 1], transform: ["translateY(10px) scale(0.99)", "translateY(0px) scale(1)"] },
          { duration: 0.28, delay: stagger(0.032, { startDelay: 0.02 }), ease: [0.22, 1, 0.36, 1] },
        );
        track("reveal-blocks", bAnim);
        void Promise.resolve((bAnim as PlaybackHandle).finished)
          .then(() => {
            scheduleMotionCleanup(cleanBlocks, () => revisionTokens.get(blocksAnchor) === blocksRev);
          })
          .catch(() => {});
      }
    },

    animateSubviewReveal(container, staggerSelector) {
      if (!container) return;
      stopKey("subview-wrap");
      stopKey("subview-items");
      const rev = bumpRevision(container);
      const items = staggerSelector
        ? Array.from(container.querySelectorAll<HTMLElement>(staggerSelector)).slice(0, MAX_STAGGER_ITEMS)
        : [];

      if (isTokibiMotionReduced()) {
        clearMotionInlineStyles([container, ...items]);
        return;
      }

      const wrapAnim = animate(
        container,
        { opacity: [0, 1], transform: ["translateY(7px)", "translateY(0px)"] },
        { duration: 0.21, ease: [0.22, 1, 0.36, 1] },
      );
      track("subview-wrap", wrapAnim);

      if (items.length > 0) {
        const itemsAnim = animate(
          items,
          { opacity: [0, 1], transform: ["translateY(8px)", "translateY(0px)"] },
          { duration: 0.25, delay: stagger(0.026, { startDelay: 0.02 }), ease: [0.22, 1, 0.36, 1] },
        );
        track("subview-items", itemsAnim);
        void Promise.all([
          Promise.resolve((wrapAnim as PlaybackHandle).finished),
          Promise.resolve((itemsAnim as PlaybackHandle).finished),
        ])
          .then(() => {
            scheduleMotionCleanup([container, ...items], () => revisionTokens.get(container) === rev);
          })
          .catch(() => {});
      } else {
        void Promise.resolve((wrapAnim as PlaybackHandle).finished)
          .then(() => {
            scheduleMotionCleanup([container], () => revisionTokens.get(container) === rev);
          })
          .catch(() => {});
      }
    },

    animateDialog({ backdrop, dialog, open, instant = false, onClosed }) {
      const dialogKey = `dialog-${backdrop.id || "modal"}`;
      stopKey(dialogKey);
      stopKey(`${dialogKey}-card`);
      const rev = bumpRevision(backdrop);

      if (instant || isTokibiMotionReduced()) {
        backdrop.hidden = !open;
        clearMotionInlineStyles([backdrop, dialog]);
        if (!open) onClosed?.();
        return;
      }

      if (open) {
        backdrop.hidden = false;
        const backAnim = animate(backdrop, { opacity: [0, 1] }, { duration: 0.18, ease: "easeOut" });
        track(dialogKey, backAnim);
        if (dialog) {
          const cardAnim = animate(
            dialog,
            { opacity: [0, 1], transform: ["translateY(14px) scale(0.975)", "translateY(0px) scale(1)"] },
            { type: "spring", stiffness: 420, damping: 34, mass: 0.85 },
          );
          track(`${dialogKey}-card`, cardAnim);
          void Promise.all([
            Promise.resolve((backAnim as PlaybackHandle).finished),
            Promise.resolve((cardAnim as PlaybackHandle).finished),
          ])
            .then(() => {
              scheduleMotionCleanup([backdrop, dialog], () => revisionTokens.get(backdrop) === rev);
            })
            .catch(() => {});
        } else {
          void Promise.resolve((backAnim as PlaybackHandle).finished)
            .then(() => {
              scheduleMotionCleanup([backdrop], () => revisionTokens.get(backdrop) === rev);
            })
            .catch(() => {});
        }
        return;
      }

      if (backdrop.hidden) {
        clearMotionInlineStyles([backdrop, dialog]);
        onClosed?.();
        return;
      }

      const backClose = animate(backdrop, { opacity: [1, 0] }, { duration: 0.14, ease: "easeIn" });
      track(dialogKey, backClose);
      let cardClose: unknown = null;
      if (dialog) {
        cardClose = animate(
          dialog,
          { opacity: [1, 0], transform: ["translateY(0px) scale(1)", "translateY(8px) scale(0.985)"] },
          { duration: 0.14, ease: "easeIn" },
        );
        track(`${dialogKey}-card`, cardClose);
      }
      const closePromises = [Promise.resolve((backClose as PlaybackHandle).finished)];
      if (cardClose) {
        closePromises.push(Promise.resolve((cardClose as PlaybackHandle).finished));
      }
      void Promise.all(closePromises)
        .then(() => {
          if (revisionTokens.get(backdrop) === rev) {
            backdrop.hidden = true;
            scheduleMotionCleanup([backdrop, dialog], () => revisionTokens.get(backdrop) === rev);
            onClosed?.();
          }
        })
        .catch(() => {});
    },

    animatePopover({ panel, open, instant = false, onClosed }) {
      if (!panel) {
        if (!open) onClosed?.();
        return;
      }
      const key = `popover-${panel.id || "overlay"}`;
      stopKey(key);
      const rev = bumpRevision(panel);

      if (instant || isTokibiMotionReduced()) {
        panel.hidden = !open;
        clearMotionInlineStyles([panel]);
        if (!open) onClosed?.();
        return;
      }

      if (open) {
        panel.hidden = false;
        const anim = animate(
          panel,
          { opacity: [0, 1], transform: ["translateY(-6px) scale(0.985)", "translateY(0px) scale(1)"] },
          { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
        );
        track(key, anim);
        void Promise.resolve((anim as PlaybackHandle).finished)
          .then(() => {
            scheduleMotionCleanup([panel], () => revisionTokens.get(panel) === rev);
          })
          .catch(() => {});
        return;
      }

      if (panel.hidden) {
        clearMotionInlineStyles([panel]);
        onClosed?.();
        return;
      }

      const closeAnim = animate(
        panel,
        { opacity: [1, 0], transform: ["translateY(0px) scale(1)", "translateY(-5px) scale(0.99)"] },
        { duration: 0.13, ease: "easeIn" },
      );
      track(key, closeAnim);
      void Promise.resolve((closeAnim as PlaybackHandle).finished)
        .then(() => {
          if (revisionTokens.get(panel) === rev) {
            panel.hidden = true;
            scheduleMotionCleanup([panel], () => revisionTokens.get(panel) === rev);
            onClosed?.();
          }
        })
        .catch(() => {});
    },

    animatePulse(target, opts = {}) {
      if (!target) return;
      const key = opts.key ?? "pulse";
      const scalePeak = opts.scalePeak ?? 1.022;
      const duration = opts.duration ?? 0.22;
      stopKey(key);

      if (isTokibiMotionReduced()) {
        clearMotionInlineStyles([target]);
        return;
      }

      const rev = bumpRevision(target);
      const anim = animate(
        target,
        { transform: ["scale(1)", `scale(${scalePeak})`, "scale(1)"] },
        { duration, ease: [0.22, 1, 0.36, 1] },
      );
      track(key, anim);
      void Promise.resolve((anim as PlaybackHandle).finished)
        .then(() => {
          scheduleMotionCleanup([target], () => revisionTokens.get(target) === rev);
        })
        .catch(() => {});
    },

    animateTabHighlight(tab, opts = {}) {
      if (!tab) return;
      const key = opts.key ?? "tab-highlight";
      stopKey(key);
      if (isTokibiMotionReduced()) {
        clearMotionInlineStyles([tab]);
        return;
      }
      const rev = bumpRevision(tab);
      const anim = animate(
        tab,
        { transform: ["scale(0.96)", "scale(1.018)", "scale(1)"] },
        { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
      );
      track(key, anim);
      void Promise.resolve((anim as PlaybackHandle).finished)
        .then(() => {
          scheduleMotionCleanup([tab], () => revisionTokens.get(tab) === rev);
        })
        .catch(() => {});
    },
  };
}
