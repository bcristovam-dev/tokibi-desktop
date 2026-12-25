import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const esbuild = require("../windows/node_modules/esbuild");

const MOBILE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MOBILE_DIR, "..", "..");
const SRC_DIR = path.join(MOBILE_DIR, "src");
const DIST_DIR = path.join(MOBILE_DIR, "dist");
const TAURI_GEN_DIR = path.join(REPO_ROOT, "apps", "windows", "src-tauri", "generated-mobile");
const ANDROID_ASSETS_DIR = path.join(REPO_ROOT, "apps", "android", "app", "src", "main", "assets", "mobile");
const WINDOWS_SPRITES_DIR = path.join(REPO_ROOT, "apps", "windows", "assets", "companion-dark-fantasy", "sprites");
const WINDOWS_WEATHER_ICONS_CSS = path.join(REPO_ROOT, "apps", "windows", "frontend", "src", "styles", "weather-icons.css");
const WINDOWS_CAL_WX_CSS = path.join(REPO_ROOT, "apps", "windows", "frontend", "src", "styles", "calendar-weather-shared.css");
const WINDOWS_AI_QUOTAS_CSS = path.join(REPO_ROOT, "apps", "windows", "frontend", "src", "styles", "ai-quotas-shared.css");
const WINDOWS_PANEL_WIDGETS_CSS = path.join(REPO_ROOT, "apps", "windows", "frontend", "src", "styles", "panel-widgets.css");

/** Página isolada do cartão HTML personalizado, igual à do Painel. */
const WINDOWS_CARD_FRAME = path.join(REPO_ROOT, "apps", "windows", "frontend", "public", "card-frame.html");

const MOBILE_SPRITE_FILES = [
  ...["marfim_solar", "musgo_relicario", "obsidiana_arcana", "carmesim_forja"].flatMap((outfit) =>
    ["idle", "dancing", "working", "cast", "sleeping"].map((motion) =>
      `tokibi_maguinho_${outfit}_64_${motion}_grid.png`)),
  "tokibi_pearl_64_idle_grid.png",
  "tokibi_obsidian_64_idle_grid.png",
  "tokibi_64_idle_grid.png",
];

/** Calcula CRC-32 IEEE para chunks PNG gerados de forma autônoma (ícones 192×192 e 512×512).
 * @param bytes Buffer binário de entrada.
 * @returns Inteiro sem sinal de 32 bits com CRC-32.
 */
function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  // Itera por todos os bytes do chunk PNG aplicando o polinômio reverso 0xedb88320.
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b += 1) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xedb88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Monta um chunk PNG `[len][type][data][crc]`.
 * @param type Identificador ASCII de 4 bytes (`IHDR`, `IDAT`, `IEND`).
 * @param data Conteúdo do chunk (entrada).
 * @returns Buffer concatenado com cabeçalho e checksum válidos.
 */
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32Bytes(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Gera ícone PNG RGBA nítido OLED + esmeralda Tokibi nas dimensões canônicas PWA (`192` e `512`).
 * @param size Lado da imagem quadrada em pixels (`192` ou `512`, entrada).
 * @returns Buffer binário PNG completo.
 */
function renderTokibiPwaIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const half = size / 2;
  const ringOuter = size * 0.38;
  const ringInner = size * 0.25;
  // Preenche cada linha RGB/Alpha desenhando fundo OLED sólido e runa geométrica menta central.
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0;
    for (let x = 0; x < size; x += 1) {
      const p = rowOff + 1 + x * 4;
      const dx = x - half;
      const dy = y - half;
      const dist = Math.hypot(dx, dy);
      const inBarH = Math.abs(dy + size * 0.08) < size * 0.06 && Math.abs(dx) < size * 0.2;
      const inStem = Math.abs(dx) < size * 0.06 && dy > -size * 0.08 && dy < size * 0.22;
      if (dist <= ringOuter && dist >= ringInner) {
        raw[p] = 46;
        raw[p + 1] = 224;
        raw[p + 2] = 182;
        raw[p + 3] = 255;
      } else if (inBarH || inStem) {
        raw[p] = 238;
        raw[p + 1] = 242;
        raw[p + 2] = 246;
        raw[p + 3] = 255;
      } else {
        raw[p] = 4;
        raw[p + 1] = 6;
        raw[p + 2] = 10;
        raw[p + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Compila a interface móvel `12×6` única e replica artefatos determinísticos para `dist`, Rust e APK. */
function buildMobileBundle() {
  // Inclui os avisos completos no JavaScript distribuído; os PNGs compartilhados tornam-se data URLs locais.
  const providerArtworkDir = path.join(REPO_ROOT, "apps/windows/assets/agent-providers");
  const providerArtworkNotices = ["AgentHUD-Apache-2.0.txt", "LobeIcons-LICENSE.txt"]
    .map((name) => readFileSync(path.join(providerArtworkDir, name), "utf8")).join("\n\n");
  rmSync(DIST_DIR, { recursive: true, force: true });
  mkdirSync(path.join(DIST_DIR, "sprites"), { recursive: true });

  esbuild.buildSync({
    entryPoints: [path.join(SRC_DIR, "main.ts")],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    loader: { ".png": "dataurl" },
    banner: { js: `/*! Imagens de provedores — avisos preservados\n${providerArtworkNotices}\n*/` },
    target: ["es2022"],
    outfile: path.join(DIST_DIR, "mobile.js"),
  });

  copyFileSync(path.join(SRC_DIR, "index.html"), path.join(DIST_DIR, "index.html"));
  const mergedMobileCss = [
    readFileSync(path.join(SRC_DIR, "styles.css"), "utf8"),
    readFileSync(WINDOWS_WEATHER_ICONS_CSS, "utf8"),
    readFileSync(WINDOWS_CAL_WX_CSS, "utf8"),
    readFileSync(WINDOWS_AI_QUOTAS_CSS, "utf8"),
    readFileSync(WINDOWS_PANEL_WIDGETS_CSS, "utf8"),
  ].join("\n\n");
  // Todo tamanho de texto passa a acompanhar `--lp-fs` (controle `Tamanho da fonte`); `1` mantém o original.
  const scalableMobileCss = mergedMobileCss.replace(
    /(font-size:\s*)((?:clamp|min|max)\([^;{}]*\)|[\d.]+(?:px|cqh|cqw))(?=\s*(?:!important)?\s*[;}])/g,
    "$1calc($2 * var(--lp-fs, 1))",
  );
  writeFileSync(path.join(DIST_DIR, "mobile.css"), scalableMobileCss);
  copyFileSync(path.join(SRC_DIR, "manifest.webmanifest"), path.join(DIST_DIR, "manifest.webmanifest"));
  copyFileSync(path.join(SRC_DIR, "sw.js"), path.join(DIST_DIR, "sw.js"));
  copyFileSync(WINDOWS_CARD_FRAME, path.join(DIST_DIR, "card-frame.html"));
  writeFileSync(path.join(DIST_DIR, "tokibi-icon-192.png"), renderTokibiPwaIconPng(192));
  writeFileSync(path.join(DIST_DIR, "tokibi-icon-512.png"), renderTokibiPwaIconPng(512));

  // Copia sprites 64×64 selecionados mantendo caminho relativo uniforme para PWA e APK offline.
  for (const spriteName of MOBILE_SPRITE_FILES) {
    copyFileSync(path.join(WINDOWS_SPRITES_DIR, spriteName), path.join(DIST_DIR, "sprites", spriteName));
  }

  for (const targetDir of [TAURI_GEN_DIR, ANDROID_ASSETS_DIR]) {
    rmSync(targetDir, { recursive: true, force: true });
    mkdirSync(path.join(targetDir, "sprites"), { recursive: true });
    for (const staticName of ["index.html", "card-frame.html", "mobile.css", "mobile.js", "manifest.webmanifest", "sw.js", "tokibi-icon-192.png", "tokibi-icon-512.png"]) {
      copyFileSync(path.join(DIST_DIR, staticName), path.join(targetDir, staticName));
    }
    for (const spriteName of MOBILE_SPRITE_FILES) {
      copyFileSync(path.join(DIST_DIR, "sprites", spriteName), path.join(targetDir, "sprites", spriteName));
    }
  }
  console.log("TOKIBI_MOBILE_BUNDLE_BUILT");
}

buildMobileBundle();
