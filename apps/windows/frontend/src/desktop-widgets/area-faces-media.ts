import type { AreaBody, AreaContext } from "./bar-widgets";
import { parseNoteConfig, type NoteTone } from "./widget-config";
import { h, icon, roundButton, track } from "./area-face-kit";

/** Desenho dos widgets de Notas e mídia, igual ao Catálogo aprovado. */

/** Papel de cada cor do Post-it: fundo, texto, texto secundário e borda. */
const NOTE_PAPER: Record<NoteTone, { gradient: string; ink: string; sub: string; edge: string }> = {
  amarelo: { gradient: "linear-gradient(150deg,#ffe98a,#f7c948)", ink: "#4a3a00", sub: "#7a6410", edge: "#fff3b8" },
  rosa: { gradient: "linear-gradient(150deg,#fbd0de,#f2a2bd)", ink: "#4a2433", sub: "#8a4c63", edge: "#ffe3ec" },
  verde: { gradient: "linear-gradient(150deg,#d6f4c6,#a9dd8f)", ink: "#25402a", sub: "#52774f", edge: "#e9fadd" },
  azul: { gradient: "linear-gradient(150deg,#cfe6fa,#9ccbf0)", ink: "#1f3550", sub: "#4a6c8c", edge: "#e2f0fc" },
};

/**
 * Post-it: papel na cor escolhida com o título e o texto da nota, mantendo as quebras de linha (2×2 e 2×1).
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
      root.append(
        h("div", { c: "f-t", s: "color:var(--f-sub)" }, "Post-it"),
        h("div", { s: `margin-top:${rows >= 2 ? 8 : 4}px;font-size:${rows >= 2 ? 15.5 : 13}px;line-height:1.35;font-weight:500;white-space:pre-wrap;overflow:hidden;overflow-wrap:anywhere;${note.text ? "" : "opacity:.65;font-style:italic"}` },
          note.text || "Escreva a nota no editor (selecione o cartão)."),
      );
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
  const share = active && snapshot.durationSeconds && snapshot.positionSeconds !== null ? Math.min(1, snapshot.positionSeconds / snapshot.durationSeconds) : 0;
  return {
    key: active ? `${w}|${snapshot.title}|${snapshot.artist}|${snapshot.playing}|${Math.round(share * 100)}|${snapshot.artworkDataUrl?.length ?? 0}|${snapshot.canPrevious}${snapshot.canPlayPause}${snapshot.canNext}` : `${w}|vazio`,
    label: active ? `Tocando agora: ${snapshot.title || "Mídia"}${snapshot.artist ? ` — ${snapshot.artist}` : ""}` : "Tocando agora: nada em reprodução",
    gradient: "linear-gradient(150deg,#7a3a8f,#2f2a78)",
    render(root) {
      if (!active) {
        root.append(h("div", "f-center", h("span", { c: "f-sub", s: "display:grid" }, icon("next", 26)), h("p", "f-empty", "Nada está tocando no Windows agora.")));
        return;
      }
      const art = h("span", { s: "width:84px;height:84px;border-radius:14px;flex:none;background:linear-gradient(135deg,#e0568b,#4b3fd1);position:relative;overflow:hidden;box-shadow:0 8px 20px #0006" });
      if (snapshot.artworkDataUrl?.startsWith("data:image/")) {
        const cover = document.createElement("img");
        cover.src = snapshot.artworkDataUrl;
        cover.alt = "";
        cover.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
        art.append(cover);
      }
      const control = (name: "prev" | "next" | "play" | "pause", main: boolean, action: "previous" | "play_pause" | "next", enabled: boolean, title: string): HTMLButtonElement => {
        const button = roundButton(name, main, undefined, title);
        button.disabled = !enabled;
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          feeds.control(action);
        });
        return button;
      };
      const controls = h("div", { c: "f-row", s: "justify-content:center;gap:14px" },
        control("prev", false, "previous", snapshot.canPrevious, "Anterior"),
        control(snapshot.playing ? "pause" : "play", true, "play_pause", snapshot.canPlayPause, snapshot.playing ? "Pausar" : "Tocar"),
        control("next", false, "next", snapshot.canNext, "Próxima"),
      );
      const heading = h("div", { s: "min-width:0" },
        h("div", { c: "f-t", s: "font-size:9.5px" }, "Tocando agora"),
        h("div", { s: "font-size:15px;font-weight:650;margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, snapshot.title || snapshot.provider || "Mídia"),
        h("div", { c: "f-sub", s: "font-size:11.5px;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, snapshot.artist || snapshot.provider),
      );
      const times = h("div", { c: "f-row f-sub", s: "font-size:10px;margin-top:5px" },
        h("span", undefined, snapshot.positionSeconds === null ? "--:--" : minutesText(snapshot.positionSeconds)),
        h("span", undefined, snapshot.durationSeconds ? minutesText(snapshot.durationSeconds) : "--:--"),
      );
      if (w >= 4) {
        root.append(h("div", { s: "display:flex;gap:14px;align-items:center;height:100%" },
          art,
          h("div", { s: "flex:1;min-width:0" }, heading, track(share * 100, "var(--f-ink)", "margin-top:10px"), times),
          controls,
        ));
        return;
      }
      root.append(
        h("div", { s: "display:flex;gap:12px;align-items:center" }, art, heading),
        track(share * 100, "var(--f-ink)", "margin-top:16px"),
        times,
        h("div", { s: "margin-top:8px" }, controls),
      );
    },
  };
}

/** Desenhos do grupo Notas e mídia, por id do catálogo. */
export const MEDIA_FACES: Record<string, (context: AreaContext) => AreaBody> = {
  note: noteFace,
  media: mediaFace,
};
