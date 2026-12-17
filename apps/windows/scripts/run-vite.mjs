import fs from "node:fs";

// Em algumas montagens do Windows, a API nativa recusa caminhos que o Node consegue ler.
// Confirma a alternativa antes de adotá-la apenas neste processo do Vite.
if (process.platform === "win32") {
  try {
    fs.realpathSync.native(process.cwd());
  } catch (error) {
    if (error.code !== "EPERM" && error.code !== "EACCES") throw error;
    fs.realpathSync(process.cwd());
    fs.realpathSync.native = fs.realpathSync;
  }
}

// Resolve a instalação local também quando o npm compartilha as dependências entre pacotes.
await import(new URL("./bin/vite.js", import.meta.resolve("vite/package.json")));
