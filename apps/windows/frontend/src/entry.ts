import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

if (isTauri() && getCurrentWindow().label === "tokibi-taskbar") {
  void import("./taskbar-window").then(({ startTaskbar }) => startTaskbar()).catch((error: unknown) => {
    console.error(error);
    void invoke("taskbar_action", { action: "failed", detail: String(error) }).catch(console.error);
  });
} else {
  void import("./main");
}
