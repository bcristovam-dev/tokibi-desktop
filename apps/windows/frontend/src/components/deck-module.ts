import { invoke, isTauri } from "@tauri-apps/api/core";
import { mountDeckApp, type DeckLiveState } from "./deck-app";
import { mountOpenbotHooksPanel } from "./openbot-hooks-panel";

/** Controle devolvido ao `main.ts` para ligar/desligar a atualização quando a aba não está visível. */
export interface DeckModuleController {
  /** Informa se a aba ESP32 Deck está ativa; fora dela a consulta periódica para. */
  setActive(active: boolean): void;
  /** Seleciona o recorte de Pet na mesma instância do Deck. */
  setPetView(active: boolean): void;
}

/** Intervalo entre consultas ao backend, em ms. */
const POLL_MS = 1500;

/**
 * Monta a aba "ESP32 Deck" dentro de `#deck-module-panel` (o app completo está em `deck-app.ts`, portado do preview v14)
 * e consulta `get_deck_agents` enquanto a aba está aberta.
 * @param announce Anuncia mudanças para a região viva do app (leitores de tela).
 * @param openDevices Abre a configuração real de conexão do Painel quando acionada pelo Deck.
 * @returns Controle para ativar/pausar a atualização.
 */
export function setupDeckModule(
  announce: (message: string) => void,
  openDevices: () => void,
): DeckModuleController {
  const panel = document.querySelector<HTMLElement>("#deck-module-panel");
  if (!panel) return { setActive: () => {}, setPetView: () => {} };

  const app = mountDeckApp(panel, openDevices);
  let active = false;
  let timer = 0;
  let lastWaiting = 0;

  // Faixa do leitor do OpenBot (opcional, desligado por padrão). O token nunca passa por aqui: a interface só
  // liga/desliga e lê "ligado ou não".
  const bar = document.createElement("div");
  bar.className = "banner";
  bar.id = "openbot-bar";
  bar.innerHTML = `<span id="openbot-bar-text"></span><button type="button" class="btn" id="openbot-bar-btn" aria-pressed="false"></button>`;
  // As faixas ficam num depósito escondido e o app as encaixa na opção "OpenBot" da aba Placa.
  const holder = panel.querySelector("#openbot-holder") ?? panel;
  holder.append(bar);
  bar.hidden = !isTauri();
  const barText = bar.querySelector<HTMLElement>("#openbot-bar-text")!;
  const barBtn = bar.querySelector<HTMLButtonElement>("#openbot-bar-btn")!;
  let openbotOn: boolean | null = null;

  /** Redesenha a faixa conforme o estado do leitor (`null` = ainda lendo). */
  function paintOpenbotBar(): void {
    if (openbotOn === null) {
      barText.textContent = "OpenBot: lendo o estado…";
      barBtn.disabled = true;
      return;
    }
    barBtn.disabled = false;
    barBtn.setAttribute("aria-pressed", String(openbotOn));
    if (openbotOn) {
      barText.innerHTML =
        "<b>OpenBot ligado.</b> Lendo só neste PC, só leitura. Mostra \"esperando você\" (pedido pendente). Quem está online e trabalhando vem dos hooks, na faixa abaixo; a API do OpenBot não diz isso. Só aparecem agentes com \"Local scripts\" ligado.";
      barBtn.textContent = "Desligar";
    } else {
      barText.innerHTML =
        "<b>OpenBot (opcional, desligado).</b> Mostra no deck quando um agente do OpenBot está esperando você. Lê só neste PC. Só aparecem agentes com \"Local scripts\" ligado, e essa chave do OpenBot também deixa scripts do PC aprovar pedidos do agente.";
      barBtn.textContent = "Ligar leitura do OpenBot";
    }
  }
  paintOpenbotBar();

  // Faixa dos hooks nas pastas dos agentes do OpenBot (opcional; instalar/desfazer/escolher pasta).
  const hooksPanel = mountOpenbotHooksPanel(panel, announce);
  holder.append(panel.querySelector("#openbot-hooks-bar")!);

  barBtn.addEventListener("click", () => {
    if (openbotOn === null) return;
    const want = !openbotOn;
    barBtn.disabled = true;
    invoke<boolean>("set_openbot_adapter", { enabled: want })
      .then((state) => {
        openbotOn = state;
        announce(state ? "Leitura do OpenBot ligada." : "Leitura do OpenBot desligada.");
      })
      .catch((error) => {
        announce(`Não consegui mudar a leitura do OpenBot: ${String(error)}`);
      })
      .finally(paintOpenbotBar);
  });

  /** Consulta o backend e entrega o retrato ao app. */
  async function refresh(): Promise<void> {
    if (!active) return;
    if (!isTauri()) {
      app.setLive(null, "Disponível só no app do Tokibi (no navegador de prévia não há hooks).");
      return;
    }
    try {
      const next = await invoke<DeckLiveState>("get_deck_agents");
      const waiting = next.agents.filter((a) => a.status === "wait").length;
      if (waiting !== lastWaiting) {
        lastWaiting = waiting;
        if (waiting > 0) announce(waiting === 1 ? "1 agente precisa de você." : `${waiting} agentes precisam de você.`);
      }
      if (next.openbot && next.openbot.enabled !== openbotOn) {
        openbotOn = next.openbot.enabled;
        paintOpenbotBar();
      }
      app.setLive(next);
    } catch (error) {
      app.setLive(null, `Não consegui ler os agentes: ${String(error)}`);
    }
  }

  return {
    setPetView: app.setPetView,
    setActive(next: boolean): void {
      if (next === active) return;
      active = next;
      app.setActive(next);
      window.clearInterval(timer);
      if (!active) return;
      void refresh();
      hooksPanel.refresh();
      timer = window.setInterval(() => void refresh(), POLL_MS);
    },
  };
}
