import chatgptArtwork from "../../../assets/agent-providers/chatgpt.png";
import claudeArtwork from "../../../assets/agent-providers/claude.png";
import antigravityArtwork from "../../../assets/agent-providers/antigravity.png";
import deepseekArtwork from "../../../assets/agent-providers/deepseek.png";
import grokArtwork from "../../../assets/agent-providers/grok.png";
import type {
  GadgetsAiConfig,
  GadgetsAiProviderQuota,
  GadgetsAiQuotaWindow,
  GadgetsAiSessionItem,
  GadgetsGithubSummary,
} from "./gadgets-hub.js";
import { cardPulls, cardSessions } from "./panel-choices.js";

/** Escapa caracteres especiais HTML garantindo saída segura para textos vindos de repositórios ou sessões.
 * @param text Texto bruto a ser higienizado para inserção no DOM (entrada).
 * @returns String segura contra injeção HTML.
 */
function escAiHtml(text: unknown): string {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Lê uma opção liga/desliga gravada como texto, com `fallback` quando não há valor salvo. */
function readAiFlag(value: unknown, fallback: boolean): boolean {
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "" ? fallback : raw !== "false" && raw !== "0";
}

/** Provedores escolhidos em um cartão, gravados em JSON, por vírgulas ou como lista. */
export function chosenAiProviders(value: unknown): string[] {
  return String(Array.isArray(value) ? value.join(",") : value ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** Formata inteiros grandes de tokens em notação compacta (`167.2M`, `238.7k`, `450`).
 * @param count Quantidade total de tokens (entrada).
 * @returns Texto compacto legível.
 */
export function formatCompactTokens(count: number): string {
  const n = Math.max(0, Number(count) || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** Formata idade relativa curta entre `updatedEpoch` e `nowEpoch` (`agora`, `11m`, `2h 34m`, `3d`).
 * @param updatedEpoch Timestamp UNIX em segundos do evento (entrada).
 * @param nowEpoch Timestamp UNIX atual em segundos (entrada).
 * @param prefixPrefixo opcional como `"há "` (entrada).
 * @returns Rótulo curto de tempo relativo.
 */
export function formatRelativeAgePt(
  updatedEpoch: number | null | undefined,
  nowEpoch: number,
  prefix = "",
): string {
  if (!updatedEpoch || updatedEpoch <= 0) return "";
  const diff = Math.max(0, Math.round(nowEpoch - updatedEpoch));
  if (diff < 45) return `${prefix}agora`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${prefix}${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${prefix}${hours} h ${remMins} min` : `${prefix}${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return `${prefix}${days}d`;
}

/** Formata horário absoluto e contagem regressiva até o próximo reset da janela (`16:54 · em 2 h 25 min`).
 * @param resetsAtEpoch Timestamp UNIX do reinício previsto (entrada).
 * @param nowEpoch Timestamp UNIX atual em segundos (entrada).
 * @returns Rótulo composto ou vazio quando expirado/ausente.
 */
export function formatQuotaResetLabel(resetsAtEpoch: number | null | undefined, nowEpoch: number): string {
  if (!resetsAtEpoch || resetsAtEpoch <= 0) return "";
  const dt = new Date(resetsAtEpoch * 1000);
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const diff = Math.max(0, resetsAtEpoch - nowEpoch);
  const mins = Math.floor(diff / 60);
  if (diff <= 60) return `${hh}:${mm} · em breve`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    const dayPrefix = dt.toDateString() === new Date(nowEpoch * 1000).toDateString() ? "" : "amanhã ";
    return `${dayPrefix}${hh}:${mm} · em ${hours} h ${remMins} min`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  const wkdays = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
  return `${wkdays[dt.getDay()]} ${hh}:${mm} · em ${days} d ${remHours} h`;
}

/** Renderiza a imagem reconhecível do provedor com recursos locais, conforme a referência visual aprovada.
 * @param provider Identificador do contrato, normalizado apenas para escolher um recurso fechado (entrada; nunca vira URL).
 * @param sizePx Lado solicitado em pixels CSS, limitado a `10..64` (entrada, padrão `14`).
 * @returns HTML decorativo com imagem PNG local ou máscara; origens desconhecidas recebem um losango neutro.
 * As imagens e suas licenças estão em `assets/agent-providers`; nenhuma imagem é buscada pela rede.
 */
export function renderAiProviderMarkHtml(provider: string, sizePx = 14): string {
  const requestedSize = Number.isFinite(sizePx) ? Math.floor(sizePx) : 14;
  const s = Math.max(10, Math.min(64, requestedSize));
  const p = provider.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const artwork: Record<string, { src: string; tint?: string }> = {
    claude: { src: claudeArtwork },
    "claude-code": { src: claudeArtwork },
    codex: { src: chatgptArtwork, tint: "#10a37f" },
    "codex-cli": { src: chatgptArtwork, tint: "#10a37f" },
    chatgpt: { src: chatgptArtwork, tint: "#10a37f" },
    openai: { src: chatgptArtwork, tint: "#10a37f" },
    antigravity: { src: antigravityArtwork },
    deepseek: { src: deepseekArtwork },
    grok: { src: grokArtwork, tint: "#f4f4f5" },
  };
  // Exige chave própria para nomes externos como `constructor` não selecionarem propriedades do protótipo.
  const mark = Object.hasOwn(artwork, p) ? artwork[p] : undefined;
  if (mark) {
    const mask = mark.tint ? ` is-mask` : "";
    const style = mark.tint ? `--ai-provider-artwork:url('${mark.src}');background-color:${mark.tint};` : "";
    return `<span class="ai-provider-mark${mask}" style="width:${s}px;height:${s}px;${style}" aria-hidden="true"><img src="${mark.src}" width="${s}" height="${s}" alt="" draggable="false"/></span>`;
  }
  if (p === "gemini") return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="#77a8ff" aria-hidden="true"><path d="M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z"/></svg>`;
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" stroke-width="1.5" aria-hidden="true"><path d="m12 4 8 8-8 8-8-8Z"/></svg>`;
}

/** Constrói anel SVG proporcional com ponteiro opcional de ritmo temporal (`paceFrac`).
 * @param percent Valor principal preenchido no anel (`0..=100`, entrada).
 * @param centerText Texto exibido no centro (`"4%"` ou `"96%"`, entrada).
 * @param strokeColor Cor principal da barra ativa (entrada).
 * @param pacePercent Posição do marcador branco de ritmo decorrido (`< 0` oculta marcador, entrada).
 * @param sizePx Diâmetro total do anel SVG em pixels (entrada).
 * @returns Markup SVG completo do anel.
 */
export function buildAiQuotaRingSvg(
  percent: number,
  centerText: string,
  strokeColor: string,
  pacePercent = -1,
  sizePx = 72,
): string {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const r = Math.round(sizePx * 0.4);
  const cx = Math.round(sizePx / 2);
  const cy = cx;
  const sw = sizePx <= 60 ? 5.5 : 7;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct / 100);
  let marker = "";
  if (pacePercent >= 0 && pacePercent <= 100) {
    const rad = ((pacePercent / 100) * 360 - 90) * (Math.PI / 180);
    const x1 = (cx + (r - sw * 0.65) * Math.cos(rad)).toFixed(1);
    const y1 = (cy + (r - sw * 0.65) * Math.sin(rad)).toFixed(1);
    const x2 = (cx + (r + sw * 0.65) * Math.cos(rad)).toFixed(1);
    const y2 = (cy + (r + sw * 0.65) * Math.sin(rad)).toFixed(1);
    marker = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  const fontSz = sizePx <= 60 ? 11.5 : 14;
  return `
    <svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" aria-hidden="true">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="${sw}"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${escAiHtml(strokeColor)}" stroke-width="${sw}"
        stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 ${cx} ${cy})"/>
      ${marker}
      <text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="#eef2f6" font-size="${fontSz}" font-weight="600">${escAiHtml(centerText)}</text>
    </svg>
  `;
}

/** Calcula a fração já decorrida da janela atual para desenhar o ponteiro de ritmo do anel. */
function computePacePercent(win: GadgetsAiQuotaWindow, nowEpoch: number): number {
  if (!win.resetsAtEpoch || !win.windowMinutes || win.resetsAtEpoch <= nowEpoch) return -1;
  const totalSec = win.windowMinutes * 60;
  const remainingSec = win.resetsAtEpoch - nowEpoch;
  if (remainingSec > totalSec) return -1;
  return Math.max(0, Math.min(100, Math.round(((totalSec - remainingSec) / totalSec) * 100)));
}

/** Renderiza os cartões de `Cotas de IA` (`quotas` / `codexbar`) com rotação, paginação e dados reais.
 * @param params Coleção de cotas recebidas, preferências de exibição e opções específicas do widget (entrada).
 * @returns Markup HTML pronto para o container do widget sem dados inventados.
 */
export function renderAiQuotasWidgetHtml(params: {
  quotas: GadgetsAiProviderQuota[] | undefined;
  aiConfig?: GadgetsAiConfig;
  options?: Record<string, unknown>;
  nowEpoch: number;
  widgetType: string;
}): string {
  const { quotas = [], aiConfig, options = {}, nowEpoch, widgetType } = params;
  const quotaMode = aiConfig?.quotaDisplay === "used" ? "used" : "remaining";

  // Filtra provedores escolhidos no widget quando configurados pelo usuário.
  const selectedProvs = chosenAiProviders(options.providers);
  const items = selectedProvs.length
    ? quotas.filter((q) => selectedProvs.includes(q.provider.toLowerCase()))
    : quotas.slice();

  if (!items.length) {
    return `
      <div class="aiq-card" style="height:100%;">
        <div class="aiq-head">
          ${renderAiProviderMarkHtml("codex", 14)}
          <span class="aiq-brand-title">Cotas de IA</span>
        </div>
        <div class="aiq-empty">${quotas.length ? "Os provedores deste cartão estão desligados." : "Nenhum provedor ligado ainda."}</div>
        <div class="aiq-note is-muted">Ligue os provedores em Geral › IA &amp; Hooks.</div>
      </div>
    `;
  }

  const showOverview = widgetType === "codexbar" && readAiFlag(options.showOverview, false);
  const pageSizeRaw = Number(options.pageSize ?? 2);
  const pageSize = Number.isFinite(pageSizeRaw) && pageSizeRaw === 0 ? items.length : Math.max(1, Math.min(4, Math.round(pageSizeRaw || 2)));
  const rotate = readAiFlag(options.rotate, true);
  const intervalRaw = Number(options.rotateInterval ?? 8);
  const intervalSec = Number.isFinite(intervalRaw) && intervalRaw >= 2 ? Math.round(intervalRaw) : 8;

  const totalSlots = items.length + (showOverview ? 1 : 0);
  const totalPages = Math.max(1, Math.ceil(totalSlots / pageSize));
  const curPage = rotate && totalPages > 1 ? Math.floor(nowEpoch / intervalSec) % totalPages : 0;
  const startIdx = curPage * pageSize;

  const cardsPool: string[] = [];
  if (showOverview) {
    cardsPool.push(renderCodexbarOverviewCard(items, quotaMode, nowEpoch));
  }

  for (let i = 0; i < items.length; i += 1) {
    cardsPool.push(
      renderProviderQuotaCard(
        items[i],
        quotaMode,
        nowEpoch,
        totalPages > 1 && i + (showOverview ? 1 : 0) === Math.min(startIdx + pageSize, totalSlots) - 1,
        totalPages,
        curPage,
      ),
    );
  }

  const visibleCards = cardsPool.slice(startIdx, startIdx + pageSize);
  const gridCls = visibleCards.length === 1 ? "aiq-grid is-single" : (visibleCards.length > 2 ? "aiq-grid is-multi" : "aiq-grid");
  return `<div class="${gridCls}">${visibleCards.join("")}</div>`;
}

function renderCodexbarOverviewCard(items: GadgetsAiProviderQuota[], quotaMode: "remaining" | "used", nowEpoch: number): string {
  const readyCount = items.filter((i) => i.status === "ready").length;
  const totTokens = items.reduce((acc, q) => acc + (q.sessionTotalTokens || 0), 0);
  return `
    <div class="aiq-card">
      <div class="aiq-head">
        ${renderAiProviderMarkHtml("codex", 14)}
        <span class="aiq-brand-title">Visão Geral</span>
        <span class="aiq-badge">${readyCount}/${items.length} ativos</span>
      </div>
      <div style="display:grid; gap:6px; flex:1; align-content:center;">
        ${items.slice(0, 4).map((q) => {
          const w0 = q.windows[0];
          const pctTxt = w0 ? (quotaMode === "used" ? `${w0.usedPercent}% usado` : `${w0.remainingPercent}% livre`) : (q.status === "needs_auth" ? "Sem login" : "Sem dados");
          return `
            <div class="aiq-meta-row">
              <span>${escAiHtml(q.title)}</span>
              <strong>${escAiHtml(pctTxt)}</strong>
            </div>
          `;
        }).join("")}
      </div>
      <div class="aiq-meta">
        <div class="aiq-meta-row"><span>Tokens acumulados</span><strong>${formatCompactTokens(totTokens)}</strong></div>
        <div class="aiq-meta-line">${formatRelativeAgePt(Math.max(0, ...items.map((q) => q.updatedAtEpoch ?? 0)) || null, nowEpoch, "Atualizado ")}</div>
      </div>
    </div>
  `;
}

function renderProviderQuotaCard(
  q: GadgetsAiProviderQuota,
  quotaMode: "remaining" | "used",
  nowEpoch: number,
  showDots: boolean,
  totalPages: number,
  curPage: number,
): string {
  const isClaude = q.provider === "claude";
  const isAgy = q.provider === "antigravity";
  const isChatgpt = q.provider === "chatgpt";
  const badgeCls = isClaude ? "is-claude" : (isAgy ? "is-antigravity" : (isChatgpt ? "is-chatgpt" : ""));
  const ageTxt = formatRelativeAgePt(q.updatedAtEpoch, nowEpoch, "há ");

  const dotsHtml = showDots
    ? `<span class="aiq-pager-dots" aria-hidden="true">${Array.from({ length: totalPages }, (_, idx) => `<i class="aiq-pager-dot ${idx === curPage ? "is-active" : ""}"></i>`).join("")}</span>`
    : "";

  const hasMetaLines = Boolean(q.lastModel || q.sessionTotalTokens > 0 || q.creditsLabel);
  const ringSz = q.windows.length > 2 ? 44 : (hasMetaLines ? 66 : 78);

  let bodyHtml = "";
  if (q.windows.length > 0) {
    const multi4 = q.windows.length > 2;
    bodyHtml = `
      <div class="${multi4 ? "aiq-rings-4" : "aiq-rings-2"}">
        ${q.windows.slice(0, 4).map((win) => {
          const used = Math.max(0, Math.min(100, Math.round(win.usedPercent)));
          const rem = Math.max(0, Math.min(100, Math.round(win.remainingPercent)));
          const showVal = quotaMode === "used" ? used : rem;
          const centerTxt = `${showVal}%`;
          const stroke = used >= 90 ? "#e84a58" : (used >= 75 ? "#f4a83e" : (isAgy ? "#38bdf8" : "#eef2f6"));
          const remCls = rem <= 10 ? "is-crit" : (rem <= 30 ? "is-warn" : "is-ok");
          const pace = computePacePercent(win, nowEpoch);
          const resetLine = formatQuotaResetLabel(win.resetsAtEpoch, nowEpoch);
          const remCaption = quotaMode === "remaining" ? `restam ${rem}%` : `usado ${used}%`;
          const headroom = !multi4 && rem >= 65 ? "Bastante disponível" : (!multi4 && rem <= 15 ? "Limite próximo" : "");
          return `
            <div class="aiq-ring-item">
              ${buildAiQuotaRingSvg(showVal, centerTxt, stroke, pace, ringSz)}
              <div class="aiq-ring-title">${escAiHtml(win.label)}</div>
              <div class="aiq-ring-rem ${remCls}">${remCaption}</div>
              ${resetLine ? `<div class="aiq-ring-sub">${escAiHtml(resetLine)}</div>` : ""}
              ${headroom ? `<div class="aiq-ring-rem is-ok" style="font-size:9px;">${headroom}</div>` : ""}
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else {
    bodyHtml = `<div class="aiq-empty">Sem dados</div>`;
  }

  let footerHtml = "";
  if (hasMetaLines && q.windows.length > 0) {
    const modelStr = q.lastEffort ? `${q.lastModel} · ${q.lastEffort}` : q.lastModel;
    const tokDetails = [
      q.inputTokens > 0 ? `Entrada ${formatCompactTokens(q.inputTokens)}` : "",
      q.outputTokens > 0 ? `Saída ${formatCompactTokens(q.outputTokens)}` : "",
      q.cachedTokens > 0 ? `Cache ${formatCompactTokens(q.cachedTokens)}` : "",
      q.reasoningTokens > 0 ? `Raciocínio ${formatCompactTokens(q.reasoningTokens)}` : "",
    ].filter(Boolean).join(" · ");
    const ctxLine = q.contextWindowTokens > 0
      ? `Última entrada ${formatCompactTokens(q.contextUsedTokens)} / janela de contexto de ${formatCompactTokens(q.contextWindowTokens)}`
      : "";
    footerHtml = `
      <div class="aiq-meta">
        ${modelStr ? `<div class="aiq-meta-row"><span>Última sessão</span><strong>${escAiHtml(modelStr)}</strong></div>` : ""}
        ${q.sessionTotalTokens > 0 ? `<div class="aiq-meta-row"><span>Tokens da sessão</span><strong>${formatCompactTokens(q.sessionTotalTokens)}</strong></div>` : ""}
        ${tokDetails ? `<div class="aiq-meta-line">${escAiHtml(tokDetails)}</div>` : ""}
        ${ctxLine ? `<div class="aiq-meta-line">${escAiHtml(ctxLine)}</div>` : ""}
        ${q.creditsLabel ? `<div class="aiq-meta-line">${escAiHtml(q.creditsLabel)}</div>` : ""}
      </div>
    `;
  } else if (q.statusNote) {
    footerHtml = `<div class="aiq-note ${q.status === "needs_auth" ? "is-auth" : "is-muted"}" title="${escAiHtml(q.statusNote)}">${escAiHtml(q.statusNote)}</div>`;
  }

  return `
    <div class="aiq-card">
      <div class="aiq-head">
        ${renderAiProviderMarkHtml(q.provider, 13)}
        <span class="aiq-brand-title">${escAiHtml(q.title)}</span>
        ${q.planLabel ? `<span class="aiq-badge ${badgeCls}">${escAiHtml(q.planLabel)}</span>` : ""}
        ${q.authBadge ? `<span class="aiq-badge">${escAiHtml(q.authBadge)}</span>` : ""}
        <span class="aiq-head-right">${escAiHtml(ageTxt)}${dotsHtml}</span>
      </div>
      ${bodyHtml}
      ${footerHtml}
    </div>
  `;
}

/** Renderiza o widget compacto `Anel de cota` (`quotaring`) usando telemetria real do provedor escolhido.
 * @param params Lista de cotas, opções do widget (`provider`, `limit`), modo de exibição e carimbo atual (entrada).
 * @returns Markup HTML interno do cartão `quotaring`.
 */
export function renderAiQuotaRingCardHtml(params: {
  quotas: GadgetsAiProviderQuota[] | undefined;
  aiConfig?: GadgetsAiConfig;
  options?: Record<string, unknown>;
  nowEpoch: number;
}): string {
  const { quotas = [], aiConfig, options = {}, nowEpoch } = params;
  const reqProv = String(options.provider || "claude").trim().toLowerCase();
  const limitIdx = Number(options.limit || 0) || 0;
  const match = quotas.find((q) => q.provider.toLowerCase() === reqProv)
    // Sem escolha salva, mostra o primeiro provedor ligado.
    ?? (options.provider ? undefined : quotas[0]);
  const colorMap: Record<string, string> = {
    claude: "#f06c4e",
    antigravity: "#38bdf8",
    codex: "#3ddc84",
    chatgpt: "#2ee0b6",
  };
  const label = match ? match.title.toUpperCase() : reqProv.toUpperCase();
  const col = colorMap[match?.provider || "codex"] || "#2ee0b6";
  const win = match?.windows[limitIdx];

  if (!win) {
    return `
      <span style="font-size:9.5px; font-weight:700; color:${col}; text-align:center;">${escAiHtml(label)}</span>
      ${buildAiQuotaRingSvg(0, "--", "rgba(255,255,255,0.22)", -1, 58)}
      <span style="font-size:9.5px; color:${match?.status === "needs_auth" ? "#f06c4e" : "#8a94a3"}; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%;">
        ${escAiHtml(!match ? "Ligue em IA & Hooks" : match.status === "needs_auth" ? "Sem login ativo" : match.windows.length ? "Sem este limite" : "Aguardando cota")}
      </span>
    `;
  }
  const pace = computePacePercent(win, nowEpoch);
  const showRem = aiConfig?.quotaDisplay !== "used";
  const ringVal = showRem ? Math.max(0, Math.min(100, Math.round(win.remainingPercent))) : Math.max(0, Math.min(100, Math.round(win.usedPercent)));
  const subTxt = showRem ? `Restam ${win.remainingPercent}% · ${win.label}` : `Usado ${win.usedPercent}% · ${win.label}`;
  return `
    <span style="font-size:9.5px; font-weight:700; color:${col}; text-align:center;">${escAiHtml(label)}</span>
    ${buildAiQuotaRingSvg(ringVal, `${ringVal}%`, col, pace, 58)}
    <span style="font-size:9.5px; color:#8a94a3; text-align:center;">${escAiHtml(subTxt)}</span>
  `;
}

/** Renderiza o cartão `SESSÕES` (`sessions`) listando sessões reais de Antigravity, Codex e Claude Code.
 * @param params Lista sanitizada de sessões, opções do cartão, contagem de células de largura e hora atual (entrada).
 * @returns Markup HTML completo para o card `sessions`.
 */
export function renderAiSessionsWidgetHtml(params: {
  sessions: GadgetsAiSessionItem[] | undefined;
  options?: Record<string, string>;
  commitsToday: number;
  widgetW: number;
  nowEpoch: number;
}): string {
  const { commitsToday, widgetW, nowEpoch } = params;
  const sessions = cardSessions(params.options, params.sessions);
  const activeN = sessions.filter((s) => s.state === "working").length;
  const waitN = sessions.filter((s) => s.state === "waiting").length;
  const idleN = sessions.filter((s) => s.state === "idle").length;

  const summaryParts = [
    activeN > 0 ? `${activeN} ${activeN === 1 ? "ativa" : "ativas"}` : "",
    waitN > 0 ? `${waitN} aguardando` : "",
    idleN > 0 ? `${idleN} ${idleN === 1 ? "ociosa" : "ociosas"}` : "",
  ].filter(Boolean);
  const summaryTxt = summaryParts.length ? summaryParts.join(" · ") : "nenhuma recente";

  const cardsHtml = sessions.slice(0, 6).map((s) => {
    const dotCls = s.state === "working"
      ? "is-working"
      : (s.state === "waiting" ? "is-waiting" : (s.state === "error" ? "is-error" : ""));
    const age = formatRelativeAgePt(s.updatedAtEpoch, nowEpoch);
    return `
      <div class="aiq-sess-item">
        <span class="aiq-dot ${dotCls}" aria-hidden="true"></span>
        ${renderAiProviderMarkHtml(s.provider, 13)}
        <div class="aiq-sess-body">
          <div class="aiq-sess-title">${escAiHtml(s.projectLabel)}</div>
          <div class="aiq-sess-sub">${escAiHtml(s.modelLabel || s.stateLabel)}</div>
        </div>
        <span class="aiq-sess-age">${escAiHtml(age)}</span>
      </div>
    `;
  }).join("");

  return `
    <div style="display:flex; align-items:baseline; justify-content:space-between; gap:8px; flex-shrink:0;">
      <div style="display:flex; align-items:baseline; gap:8px; min-width:0;">
        <span style="font-size:10px; font-weight:700; color:#f06c4e; letter-spacing:0.1em;">SESSÕES</span>
        <span style="font-size:10.5px; color:#8a94a3; white-space:nowrap;">${escAiHtml(summaryTxt)}</span>
      </div>
      ${commitsToday > 0 ? `<span style="font-size:9.5px; color:#7c8798;">Git hoje: ${commitsToday}</span>` : ""}
    </div>
    <div class="aiq-sess-grid ${widgetW < 5 ? "is-single" : ""}">
      ${cardsHtml || `<div style="grid-column:1 / -1; padding:14px 10px; text-align:center; font-size:10.5px; color:#6e7787;">${params.sessions?.length ? "Nenhuma sessão dentro do que este cartão mostra." : "Nenhuma sessão recente. Ligue seus programas em IA &amp; Hooks, no Painel do PC."}</div>`}
    </div>
  `;
}

/** Renderiza o cartão `GITHUB` (`github`) com `@handle`, sino, pedidos de revisão e PRs com badge de CI.
 * @param summary Resumo autenticado vindo de `liveSignals.githubSummary` (entrada).
 * @param options Opções do cartão, com os repositórios e a parte escolhida (entrada).
 * @returns Markup HTML interno completo do widget `github`.
 */
export function renderGithubSummaryWidgetHtml(summary: GadgetsGithubSummary | undefined, options?: Record<string, string>): string {
  const s: GadgetsGithubSummary = summary || {
    status: "unavailable",
    handle: "",
    unreadNotifications: 0,
    reviewRequestedCount: 0,
    openPrsCount: 0,
    reviewRequests: [],
    myPrs: [],
    statusNote: "Carregando GitHub CLI...",
    updatedAtEpoch: null,
  };

  const bellBadge = `
    <span style="display:inline-flex; align-items:center; gap:4px; font-size:10px; padding:2px 7px; border-radius:7px; border:1px solid rgba(255,255,255,0.12); background:${s.unreadNotifications > 0 ? "rgba(46,224,182,0.14)" : "rgba(255,255,255,0.04)"}; color:${s.unreadNotifications > 0 ? "#2ee0b6" : "#cbd5e1"};">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      <span>${s.unreadNotifications}</span>
    </span>
  `;

  if (s.status !== "ready") {
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-shrink:0;">
        <span style="font-size:10px; font-weight:700; color:#8a94a3; letter-spacing:0.1em;">GITHUB</span>
        ${bellBadge}
      </div>
      <div class="aiq-empty">${escAiHtml(s.statusNote || "GitHub indisponível")}</div>
    `;
  }

  const { review, mine } = cardPulls(options, s);
  // Com uma parte só, ela ocupa o espaço da outra.
  const room = review && mine ? { review: 3, mine: 4 } : { review: 8, mine: 8 };
  return `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-shrink:0;">
      <div style="display:flex; align-items:baseline; gap:7px; min-width:0;">
        <span style="font-size:10px; font-weight:700; color:#8a94a3; letter-spacing:0.1em;">GITHUB</span>
        <span style="font-size:10.5px; color:#9aa4b2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">@${escAiHtml(s.handle)}</span>
      </div>
      ${bellBadge}
    </div>

    ${review ? `<div class="aiq-gh-sec">
      <div class="aiq-gh-hdr"><span>PEDIDOS DE REVISÃO</span><strong>${review.total}</strong></div>
      ${review.items.length
        ? review.items.slice(0, room.review).map((pr) => `
          <div class="aiq-gh-row">
            <span class="aiq-gh-repo">${escAiHtml(pr.repo)}#${pr.number}</span>
            <span class="aiq-gh-pr-title">${escAiHtml(pr.title)}</span>
          </div>
        `).join("")
        : `<div style="font-size:10.5px; color:#cbd5e1; font-weight:500;">Sem revisões pendentes</div>`}
    </div>` : ""}

    ${mine ? `<div class="aiq-gh-sec" style="margin-top:4px;">
      <div class="aiq-gh-hdr"><span>MEUS PULL REQUESTS</span><strong>${mine.total}</strong></div>
      ${mine.items.length
        ? mine.items.slice(0, room.mine).map((pr) => {
          const ciCls = pr.ciState === "passing" ? "is-passing" : (pr.ciState === "failing" ? "is-failing" : (pr.ciState === "pending" ? "is-pending" : ""));
          return `
            <div class="aiq-gh-row">
              <span class="aiq-gh-repo">${escAiHtml(pr.repo)}#${pr.number}</span>
              <span class="aiq-gh-pr-title">${escAiHtml(pr.title)}</span>
              ${pr.ciLabel ? `<span class="aiq-ci-pill ${ciCls}">${escAiHtml(pr.ciLabel)}</span>` : ""}
            </div>
          `;
        }).join("")
        : `<div style="font-size:10.5px; color:#7c8798;">Nenhum pull request aberto</div>`}
    </div>` : ""}
  `;
}
