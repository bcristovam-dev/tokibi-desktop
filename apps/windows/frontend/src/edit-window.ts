import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { mountEditMode, type EditBridge, type EditChange, type EditedCard, type EditState } from "./desktop-widgets/edit-mode";
import "./styles.css";
import "./styles/edit-window.css";

/**
 * Janela de edição: cobre o monitor escolhido e deixa mexer nos widgets da área de trabalho e da barra,
 * com a Galeria ao lado. Quem guarda as mudanças é a janela principal; esta só as envia.
 */
export async function startEditWindow(): Promise<void> {
  const host = document.querySelector<HTMLElement>("#app")!;
  const bridge: EditBridge = {
    loadState: () => invoke<EditState>("desktop_edit_state"),
    commit(change: EditChange) {
      void invoke("desktop_edit_commit", { change }).catch(console.error);
    },
    close() {
      // Se o pedido ao Core falhar, a janela se fecha sozinha: a edição nunca pode ficar presa sobre o monitor.
      void invoke("desktop_edit_close").catch(() => getCurrentWindow().close()).catch(console.error);
    },
    configure: (pick, anchor) => invoke("desktop_edit_options", { card: pick, anchor }),
    prepare: () => void invoke("desktop_options_prepare").catch(() => undefined),
    onState(handler) {
      void listen<EditState>("desktop-edit-state", ({ payload }) => handler(payload));
    },
    onCard(handler) {
      void listen<EditedCard>("desktop-edit-card", ({ payload }) => handler(payload));
    },
  };
  try {
    await mountEditMode(host, bridge);
  } catch (error) {
    // Sem a tela de edição não há como sair por ela: fecha a janela para devolver o monitor.
    console.error(error);
    bridge.close();
  }
}
