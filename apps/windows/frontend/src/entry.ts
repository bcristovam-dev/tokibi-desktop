import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

const windowLabel = isTauri() ? getCurrentWindow().label : "";
// As barras secundárias usam o mesmo ponto de entrada e um rótulo com o HWND do Explorer.
if (windowLabel === "tokibi-taskbar" || /^tokibi-taskbar-secondary-[1-9]\d*$/.test(windowLabel)) {
  void import("./taskbar-window").then(({ startTaskbar }) => startTaskbar()).catch((error: unknown) => {
    console.error(error);
    void invoke("taskbar_action", { action: "failed", detail: String(error) }).catch(console.error);
  });
} else if (windowLabel === "tokibi-edit") {
  // Janela de edição dos widgets: cobre um monitor, criada pelo Core a pedido da janela principal.
  void import("./edit-window").then(({ startEditWindow }) => startEditWindow()).catch(console.error);
} else if (windowLabel === "tokibi-options") {
  // Painel de opções de um widget, aberto ao lado do cartão na área de trabalho.
  void import("./options-window").then(({ startOptionsWindow }) => startOptionsWindow()).catch(console.error);
} else if (/^tokibi-area-[1-9]\d*$/.test(windowLabel)) {
  // Janelas de widgets da área de trabalho: uma por monitor, criadas pelo Core.
  void import("./area-window").then(({ startAreaWindow }) => startAreaWindow()).catch(console.error);
} else {
  void import("./main");
}
