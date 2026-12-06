import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

const windowLabel = isTauri() ? getCurrentWindow().label : "";
// As barras secundárias usam o mesmo ponto de entrada e um rótulo com o HWND do Explorer.
if (windowLabel === "tokibi-taskbar" || /^tokibi-taskbar-secondary-[1-9]\d*$/.test(windowLabel)) {
  void import("./taskbar-window").then(({ startTaskbar }) => startTaskbar()).catch((error: unknown) => {
    console.error(error);
    void invoke("taskbar_action", { action: "failed", detail: String(error) }).catch(console.error);
  });
} else {
  void import("./main");
}
