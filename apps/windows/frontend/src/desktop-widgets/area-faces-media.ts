import type { AreaBody, AreaContext } from "./bar-widgets";
import { parseNoteConfig, type NoteTone } from "./widget-config";
import { coverBackdrop, prepareCoverBackdrop } from "./area-cover";
import { clampStyle, FIT_LINE, fitText, h, icon, iconNote, roundButton, track } from "./area-face-kit";

/** Desenho dos widgets de Notas e mídia, igual ao Catálogo aprovado. */

/** Papel de cada cor do Post-it: fundo, texto, texto secundário e borda. */
const NOTE_PAPER: Record<NoteTone, { gradient: string; ink: string; sub: string; edge: string }> = {
  amarelo: { gradient: "linear-gradient(150deg,#ffe98a,#f7c948)", ink: "#4a3a00", sub: "#7a6410", edge: "#fff3b8" },
  rosa: { gradient: "linear-gradient(150deg,#fbd0de,#f2a2bd)", ink: "#4a2433", sub: "#8a4c63", edge: "#ffe3ec" },
  verde: { gradient: "linear-gradient(150deg,#d6f4c6,#a9dd8f)", ink: "#25402a", sub: "#52774f", edge: "#e9fadd" },
  azul: { gradient: "linear-gradient(150deg,#cfe6fa,#9ccbf0)", ink: "#1f3550", sub: "#4a6c8c", edge: "#e2f0fc" },
};

/** Letras possíveis do Post-it, da nota curta à mais longa. */
const NOTE_SIZES = [40, 34, 29, 25, 22, 19.5, 17.5, 16, 14.5, 13.5, 12.5] as const;

/**
 * Post-it: a nota ocupa o papel inteiro, com a letra tão grande quanto o texto permitir e as quebras de linha mantidas (2×2 e 2×1).
 * @param context Tamanho e configuração.
 */
function noteFace({ config, h: rows }: AreaContext): AreaBody {
  const note = parseNoteConfig(config);
  const paper = NOTE_PAPER[note.tone] ?? NOTE_PAPER.amarelo;
  return {
    key: `${rows}|${note.tone}|${note.text}`,
    label: note.text ? `Post-it: ${note.text}` : "Post-it",
    look: "note",
    gradient: paper.gradient,
    vars: { "--f-ink": paper.ink, "--f-sub": paper.sub, "--f-edge": paper.edge },
    render(root) {
      const text = note.text || "Clique para escrever a nota.";
      const height = rows >= 2 ? 212 : 82;
      const smallest = NOTE_SIZES[NOTE_SIZES.length - 1]!;
      // Uma lista escrita linha a linha não precisa de letra de título; a nota vazia fica discreta.
      const paragraphs = text.split("\n").length;
      const sizes = NOTE_SIZES.filter((size) => size <= (note.text ? (paragraphs > 2 ? 25 : 40) : 19.5));
      // Em listas, primeiro tenta deixar cada item em uma linha só.
      const listSize = paragraphs > 2 ? fitText(text, sizes.filter((size) => size >= 19.5), { width: 212, height, weight: 600, lines: paragraphs }) : undefined;
      const size = listSize ?? fitText(text, sizes, { width: 212, height, weight: 600 }) ?? smallest;
      const title = paragraphs === 1 && size >= 29;
      root.append(h("div", { s: "display:grid;align-content:center;height:100%" },
        h("div", { s: `${clampStyle(size, Math.floor(height / (size * FIT_LINE)))};font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere;text-wrap:pretty;${title ? "text-align:center;" : ""}${note.text ? "" : "opacity:.7;font-style:italic;font-weight:500"}` }, text),
      ));
    },
  };
}

/** Tempo como `m:ss`. @param seconds Segundos. */
function minutesText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Tocando agora: capa, faixa, artista, barra de progresso e os controles do Windows (2×2); no cartão largo (4×1) os controles ficam à direita.
 * @param context Tamanho e fontes de dados.
 */
function mediaFace({ w, feeds }: AreaContext): AreaBody {
  const snapshot = feeds.media();
  const active = snapshot !== undefined && snapshot.available;
  const artwork = active && snapshot.artworkDataUrl?.startsWith("data:image/") ? snapshot.artworkDataUrl : undefined;
  const share = active && snapshot.durationSeconds && snapshot.positionSeconds !== null ? Math.min(1, snapshot.positionSeconds / snapshot.durationSeconds) : 0;
  return {
    key: active ? `${w}|${snapshot.title}|${snapshot.artist}|${snapshot.playing}|${Math.round(share * 100)}|${snapshot.artworkDataUrl?.length ?? 0}|${snapshot.canPrevious}${snapshot.canPlayPause}${snapshot.canNext}|${snapshot.durationSeconds ? 1 : 0}` : `${w}|vazio`,
    label: active ? `Tocando agora: ${snapshot.title || "Mídia"}${snapshot.artist ? ` — ${snapshot.artist}` : ""}` : "Tocando agora: nada em reprodução",
    // No estilo Colorido o cartão tem as cores da capa; sem capa vale a cor da paleta.
    gradient: coverBackdrop(artwork),
    render(root) {
      if (!active) {
        root.append(iconNote("music", "Nada está tocando no Windows agora.", w >= 4));
        return;
      }
      const wide = w >= 4;
      // Sem duração (rádio, transmissão) a linha do tempo sai e a capa e os botões crescem.
      const timed = Boolean(snapshot.durationSeconds);
      const side = wide ? 84 : timed ? 104 : 122;
      const art = h("span", { s: `display:grid;place-items:center;width:${side}px;height:${side}px;border-radius:16px;flex:none;background:linear-gradient(135deg,#e0568b,#4b3fd1);color:#fff;position:relative;overflow:hidden;box-shadow:0 8px 20px #0006` }, icon("music", Math.round(side * 0.42)));
      if (artwork) {
        if (!coverBackdrop(artwork)) {
          // Primeira vez desta capa: aplica o fundo assim que ficar pronto, se a música ainda for a mesma.
          void prepareCoverBackdrop(artwork).then((backdrop) => {
            if (backdrop && art.isConnected) art.closest<HTMLElement>(".dw-card")?.style.setProperty("--cg", backdrop);
          });
        }
        const cover = document.createElement("img");
        cover.src = artwork;
        cover.alt = "";
        cover.addEventListener("error", () => cover.remove());
        cover.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block";
        art.append(cover);
      }
      const control = (name: "prev" | "next" | "play" | "pause", main: boolean, action: "previous" | "play_pause" | "next", enabled: boolean, title: string): HTMLButtonElement => {
        const button = roundButton(name, main, undefined, title, main ? (wide ? 50 : timed ? 54 : 58) : wide ? 38 : 44);
        button.disabled = !enabled;
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          feeds.control(action);
        });
        return button;
      };
      const controls = h("div", { c: "f-row", s: `justify-content:center;flex:none;gap:${wide ? 10 : 16}px` },
        control("prev", false, "previous", snapshot.canPrevious, "Anterior"),
        control(snapshot.playing ? "pause" : "play", true, "play_pause", snapshot.canPlayPause, snapshot.playing ? "Pausar" : "Tocar"),
        control("next", false, "next", snapshot.canNext, "Próxima"),
      );
      const title = snapshot.title || snapshot.provider || "Mídia";
      const artist = snapshot.artist || snapshot.provider;
      const timeline = timed && h("div", undefined,
        track(share * 100, "var(--f-ink)"),
        h("div", { c: "f-row f-sub", s: "font-size:11.5px;margin-top:5px" },
          h("span", undefined, snapshot.positionSeconds === null ? "--:--" : minutesText(snapshot.positionSeconds)),
          h("span", undefined, snapshot.durationSeconds ? minutesText(snapshot.durationSeconds) : "--:--"),
        ),
      );
      if (wide) {
        root.append(h("div", { s: "display:flex;gap:16px;align-items:center;height:100%" },
          art,
          h("div", { s: "display:grid;grid-template-columns:minmax(0,1fr);gap:9px;flex:1;min-width:0" },
            h("div", undefined, h("div", { c: "f-cut", s: "font-size:18px;font-weight:650" }, title), h("div", { c: "f-sub f-cut", s: "font-size:13px;margin-top:2px" }, artist)),
            timeline,
          ),
          controls,
        ));
        return;
      }
      // Ao lado da capa: título em até três linhas, com a maior letra que couber, e o artista em até duas.
      const room = 214 - side - 12;
      const size = fitText(title, [21, 19, 17, 15.5, 14.5], { width: room, height: 58, weight: 650, lines: 3 }) ?? 14.5;
      root.append(h("div", "f-fill",
        h("div", { s: "display:flex;gap:12px;align-items:center" }, art,
          h("div", { s: "flex:1;min-width:0;overflow-wrap:anywhere" }, h("div", { s: `font-weight:650;${clampStyle(size, 3)}` }, title), h("div", { c: "f-sub", s: `margin-top:4px;${clampStyle(12.5, 2)}` }, artist)),
        ),
        timeline,
        controls,
      ));
    },
  };
}

/** Desenhos do grupo Notas e mídia, por id do catálogo. */
export const MEDIA_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  note: noteFace,
  media: mediaFace,
};
