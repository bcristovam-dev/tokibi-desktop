import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("../", import.meta.url));
const versionLock = resolve(appDir, "../../target/tokibi-desktop-version.lock");
const manifestFiles = ["package.json", "package-lock.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock", "../../CHANGELOG.md"];
const cargoVersion = /(^\[package\][ \t]*\r?\n(?:(?!^\[)[\s\S])*?^version[ \t]*=[ \t]*")([^"\r\n]+)(")/m;
const cargoLockVersion = /(^\[\[package\]\]\r?\nname = "tokibi-desktop"\r?\nversion = ")([^"\r\n]+)(")/m;
const changelogHeading = /^## \[([^\]\r\n]+)\] - ([^\r\n]+?)[ \t]*(?=\r?$)/m;
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const incrementIndex = new Map([["major", 0], ["minor", 1], ["patch", 2]]);

/** Lê os seis arquivos de versão e recusa divergências antes de qualquer gravação. */
function readState() {
  const files = manifestFiles.map((name) => {
    const path = resolve(appDir, name);
    return { name, path, content: readFileSync(path, "utf8") };
  });
  const [manifest, npmLock, tauri, cargo, cargoLock, changelog] = files;
  const { version } = JSON.parse(manifest.content);
  const lock = JSON.parse(npmLock.content);
  const latest = changelog.content.match(changelogHeading);
  if (!stableVersion.test(version ?? "")) throw new Error("Versão inválida do Tokibi Desktop em package.json.");
  if (!/^(Em desenvolvimento|\d{4}-\d{2}-\d{2})$/.test(latest?.[2] ?? "")) {
    throw new Error("A seção mais recente do CHANGELOG.md precisa de uma versão em desenvolvimento ou da data da release.");
  }

  const versions = [
    ["package-lock.json", lock.version], ["package-lock.json (raiz)", lock.packages?.[""]?.version],
    [tauri.name, JSON.parse(tauri.content).version], [cargo.name, cargo.content.match(cargoVersion)?.[2]],
    [cargoLock.name, cargoLock.content.match(cargoLockVersion)?.[2]], ["CHANGELOG.md (seção mais recente)", latest?.[1]],
  ];
  const mismatches = versions.filter(([, value]) => value !== version);
  if (mismatches.length) {
    throw new Error(`Esperado ${version} conforme package.json. Divergências em ${mismatches.map(([name, value]) => `${name} (${value ?? "ausente"})`).join(", ")}.`);
  }
  return { files, version, latest };
}

/**
 * Prepara gravações no mesmo volume e restaura as versões anteriores se uma troca falhar.
 * @param {object[]} files Entradas com caminho, conteúdo anterior e novo conteúdo já calculado e validado.
 */
function replaceFiles(files) {
  const staged = [];
  const applied = [];
  const preserve = new Set();
  try {
    // Prepara os arquivos antes da primeira substituição. Uma falha de escrita preserva todos os originais.
    for (const file of files) {
      const temporary = join(dirname(file.path), `.${basename(file.path)}.version-${process.pid}.tmp`);
      const handle = openSync(temporary, "wx");
      staged.push({ ...file, temporary });
      try {
        writeFileSync(handle, file.next);
      } finally {
        closeSync(handle);
      }
    }
    // Troca cada arquivo atomicamente no próprio diretório e registra as trocas que podem precisar de reversão.
    for (const file of staged) {
      renameSync(file.temporary, file.path);
      applied.push(file);
    }
  } catch (error) {
    const rollbackErrors = [];
    // Desfaz as trocas concluídas em ordem inversa e informa quais arquivos exigem revisão se a restauração falhar.
    for (const file of applied.reverse()) {
      try {
        writeFileSync(file.temporary, file.content, { flag: "wx" });
        renameSync(file.temporary, file.path);
      } catch {
        preserve.add(file.temporary);
        rollbackErrors.push(`${file.name} (${file.temporary})`);
      }
    }
    if (rollbackErrors.length) {
      throw new Error(`A atualização falhou. Revise a restauração de ${rollbackErrors.join(", ")}.`, { cause: error });
    }
    throw error;
  } finally {
    // Preserva as cópias de recuperação que não puderam ser restauradas.
    for (const file of staged) {
      if (!preserve.has(file.temporary)) rmSync(file.temporary, { force: true });
    }
  }
}

/**
 * Incrementa a versão da entrega Windows e acrescenta uma entrada no changelog.
 * @param {string} level Parte da versão a incrementar, entre patch, minor e major.
 * @param {string} description Resumo de uma linha em linguagem de usuário, gravado na nova seção.
 */
function bump(level, description) {
  const index = incrementIndex.get(level);
  if (index === undefined || !description?.trim() || /[\r\n\u0000]/.test(description)) {
    throw new Error('Use npm run version:bump -- patch|minor|major "Resumo da alteração".');
  }

  mkdirSync(dirname(versionLock), { recursive: true });
  const lock = openSync(versionLock, "wx");
  try {
    const { files, version, latest } = readState();
    const parts = version.split(".").map(BigInt);
    const next = parts.map((value, position) => position < index ? value : position === index ? value + 1n : 0n).join(".");
    const [manifest, npmLock, tauri, cargo, cargoLock, changelog] = files;
    const lockData = JSON.parse(npmLock.content);
    npmLock.next = { ...lockData, version: next };
    npmLock.next.packages[""].version = next;
    manifest.next = { ...JSON.parse(manifest.content), version: next };
    tauri.next = { ...JSON.parse(tauri.content), version: next };
    // Mantém a indentação JSON dos manifestos e respeita as quebras de linha de cada arquivo.
    for (const file of [manifest, npmLock, tauri]) {
      const eol = file.content.includes("\r\n") ? "\r\n" : "\n";
      file.next = `${JSON.stringify(file.next, null, 2)}\n`.replaceAll("\n", eol);
    }
    cargo.next = cargo.content.replace(cargoVersion, (_, before, _previous, after) => `${before}${next}${after}`);
    cargoLock.next = cargoLock.content.replace(cargoLockVersion, (_, before, _previous, after) => `${before}${next}${after}`);

    const eol = changelog.content.includes("\r\n") ? "\r\n" : "\n";
    const previousHeading = latest[2] === "Em desenvolvimento" ? `## [${version}] - Não publicada` : latest[0];
    changelog.next = changelog.content.replace(changelogHeading, () =>
      [`## [${next}] - Em desenvolvimento`, "", `- ${description.trim()}`, "", previousHeading].join(eol));
    replaceFiles(files);
    console.log(`Tokibi Desktop ${version} → ${next}. Versões e changelog atualizados.`);
  } finally {
    closeSync(lock);
    rmSync(versionLock);
  }
}

try {
  const [command, ...args] = process.argv.slice(2);
  if (command === "check" && args.length === 0) {
    console.log(`Tokibi Desktop ${readState().version}. Versões sincronizadas.`);
  } else if (command === "bump" && args.length === 2) {
    bump(...args);
  } else {
    throw new Error('Use npm run version:check ou npm run version:bump -- patch|minor|major "Resumo".');
  }
} catch (error) {
  console.error(`Versão do Tokibi Desktop: ${error.message}`);
  process.exitCode = 1;
}
