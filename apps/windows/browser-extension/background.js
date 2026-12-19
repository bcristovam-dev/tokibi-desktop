const api = globalThis.browser ?? globalThis.chrome;
const endpoint = "http://127.0.0.1:14781/v1/media";
const icons = new Map();
const covers = new Map();
const primeCovers = new Map();
const primeTabs = new Map();
const primeSessionKey = "tokibiPrimeCover";
const primeSessionLifetime = 6 * 60 * 60 * 1000;
let primeSession;
let sending = false;
let pending = false;
let timer;
/** Abas audíveis sem capa na última leitura e quantas releituras rápidas já foram feitas para elas. */
let missingCoverKey = "";
let missingCoverTries = 0;

/**
 * Libera o envio periódico quando uma API do navegador demora além do orçamento.
 * @param {Promise<*>} task Operação já iniciada. Ela pode terminar depois, sem segurar o publicador.
 * @param {number} milliseconds Tempo máximo de espera.
 * @param {*} fallback Valor retornado caso o prazo se esgote.
 */
async function within(task, milliseconds, fallback) {
  let handle;
  try {
    return await Promise.race([
      task,
      new Promise((resolve) => { handle = setTimeout(() => resolve(fallback), milliseconds); }),
    ]);
  } finally {
    clearTimeout(handle);
  }
}

/**
 * Lê somente o corpo limitado de uma resposta sem repassar seus cabeçalhos.
 * @param {Response} response Resposta de imagem ou página pública já solicitada.
 * @param {number} limit Tamanho máximo em bytes antes de abandonar a leitura.
 */
async function boundedBody(response, limit) {
  if (!response.ok || !response.body || Number(response.headers.get("Content-Length")) > limit) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  // Encerra no fim do fluxo ou ao ultrapassar o limite, inclusive sem Content-Length.
  while (size <= limit) {
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks, { type: response.headers.get("Content-Type") || "" });
    size += value.byteLength;
    chunks.push(value);
  }
  await reader.cancel();
  return null;
}

/**
 * Reduz uma imagem para o formato usado pelo Top Notch.
 * @param {string} source Endereço de imagem previamente validado ou recurso interno de favicon.
 * @param {"icon"|"cover"} kind Tipo de imagem, que determina tamanho, recorte e formato.
 * @param {AbortSignal} [signal] Prazo compartilhado entre as tentativas de baixar uma capa.
 * @returns {Promise<string|null>} Data URL curta ou null se a imagem não puder ser decodificada.
 */
async function readImage(source, kind, signal = AbortSignal.timeout(2500)) {
  try {
    const isCover = kind === "cover";
    const inputLimit = isCover ? 2_097_152 : 262_144;
    const result = await fetch(source, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    });
    const body = await boundedBody(result, inputLimit);
    if (!body) return null;
    const bitmap = await createImageBitmap(body);
    if (isCover && Math.min(bitmap.width, bitmap.height) < 96) {
      bitmap.close();
      return null;
    }
    const edge = isCover ? 144 : 32;
    const canvas = new OffscreenCanvas(edge, edge);
    const context = canvas.getContext("2d", { alpha: !isCover });
    const scale = edge / (isCover ? Math.min(bitmap.width, bitmap.height) : Math.max(bitmap.width, bitmap.height));
    const width = bitmap.width * scale;
    const height = bitmap.height * scale;
    context.drawImage(bitmap, (edge - width) / 2, (edge - height) / 2, width, height);
    bitmap.close();
    const type = isCover ? "image/jpeg" : "image/png";
    let image = await canvas.convertToBlob({ type, quality: 0.84 });
    if (isCover && image.size > 16_384) image = await canvas.convertToBlob({ type, quality: 0.66 });
    if (image.type !== type || image.size > (isCover ? 16_384 : 6_120)) return null;
    const bytes = new Uint8Array(await image.arrayBuffer());
    return `data:${type};base64,` + btoa(String.fromCharCode(...bytes));
  } catch {
    return null;
  }
}

/**
 * Aceita somente data URL de imagem, endereço da página ou CDN HTTPS pública para a leitura.
 * @param {string} value URL publicada pela página ou pelo navegador, tratada como dado não confiável.
 * @param {URL} page Página onde a mídia está em execução, usada para resolver URLs relativas.
 */
function safeImageUrl(value, page) {
  if (typeof value !== "string" || !value || value.length > 262_144) return null;
  let source;
  try { source = new URL(value, page.href); } catch { return null; }
  if (source.username || source.password) return null;
  if (source.protocol === "data:") return /^data:image\//i.test(source.href) ? source.href : null;
  if (source.protocol !== "https:" && source.protocol !== "http:") return null;
  if (source.origin === page.origin) return source.href;
  if (source.protocol === "https:" && /[a-z]/i.test(source.hostname)
      && !source.hostname.includes(":") && source.hostname.includes(".")) return source.href;
  return null;
}

/**
 * Usa a imagem da aba diretamente e recorre à URL informada pelo navegador quando necessário.
 * @param {string|undefined} favicon URL da imagem da aba, usada somente na extensão.
 * @param {URL} page Endereço da aba consultado localmente para acessar o cache do navegador.
 * @param {boolean} canUseCache Indica que o navegador concedeu acesso à API de favicons.
 */
async function faviconData(favicon, page, canUseCache) {
  const key = `${page.origin}|${favicon ?? page.pathname}`;
  if (icons.has(key)) return icons.get(key);
  let icon = null;
  if (favicon && canUseCache) {
    const cached = new URL(api.runtime.getURL("/_favicon/"));
    cached.searchParams.set("pageUrl", page.href);
    cached.searchParams.set("size", "32");
    icon = await readImage(cached.href, "icon");
  }
  if (!icon) {
    const source = safeImageUrl(favicon, page);
    if (source) icon = await readImage(source, "icon");
  }
  if (icon) {
    if (icons.size >= 32) icons.delete(icons.keys().next().value);
    icons.set(key, icon);
  }
  return icon;
}

/**
 * Lê somente imagens que a página associa à mídia. Executada na aba, sem acesso ao pareamento.
 * @param {string} expectedUrl Endereço da aba audível no momento em que a consulta foi agendada.
 * @returns {{images: string[], canonical: string}} Candidatos de imagem e endereço canônico publicado pela aba.
 */
function pageArtworkCandidates(expectedUrl) {
  if (location.href !== expectedUrl) return { images: [], canonical: "", positionSeconds: null, durationSeconds: null };
  const result = [];
  const session = navigator.mediaSession?.metadata;
  const artwork = session?.artwork;
  if (Array.isArray(artwork)) {
    // Guarda no máximo as quatro primeiras variantes publicadas pela própria sessão.
    for (const { src } of artwork.slice(0, 4)) {
      if (typeof src === "string" && src.length <= 262_144) result.push(src);
    }
  }
  const players = Array.from(document.querySelectorAll("video, audio")).slice(0, 24);
  const activePlayer = players.find((element) => !element.paused && !element.ended) || players[0];
  const rawPos = activePlayer && Number.isFinite(activePlayer.currentTime) && activePlayer.currentTime >= 0
    ? Math.floor(activePlayer.currentTime)
    : null;
  const rawDur = activePlayer && Number.isFinite(activePlayer.duration) && activePlayer.duration > 0
    ? Math.floor(activePlayer.duration)
    : null;
  const video = players.find((element) => !element.paused && !element.ended && element.poster);
  if (video) result.push(video.poster);
  const type = document.querySelector('meta[property="og:type"]')?.content || "";
  const pageTitle = document.querySelector('meta[property="og:title"]')?.content?.trim().toLowerCase() || "";
  const mediaTitle = session?.title?.trim().toLowerCase() || "";
  const social = document.querySelector('meta[property="og:image"]')?.content;
  const describesMedia = /^(video|music)(\.|$)/i.test(type)
    || (mediaTitle.length >= 8 && pageTitle.includes(mediaTitle));
  if (social && describesMedia) result.push(social);
  return {
    images: result,
    canonical: document.querySelector('link[rel="canonical"]')?.href
      || document.querySelector('meta[property="og:url"]')?.content || "",
    positionSeconds: rawPos !== null && rawPos <= 86_400 ? rawPos : null,
    durationSeconds: rawDur !== null && rawDur <= 86_400 ? rawDur : null,
  };
}

/**
 * Miniatura pública de um vídeo do YouTube a partir do identificador no endereço da aba.
 * Não depende de a página já ter publicado a capa na sessão de mídia, o que costuma levar alguns segundos.
 * @param {URL} page Aba audível.
 * @returns {string|null} Endereço da miniatura 16:9 (sem as faixas pretas da hqdefault) ou null.
 */
function youtubeThumbnail(page) {
  if (page.protocol !== "https:" || page.port) return null;
  const host = page.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtube.com") {
    const segments = page.pathname.split("/").filter(Boolean);
    id = page.pathname === "/watch" ? page.searchParams.get("v")
      : ["shorts", "live", "embed"].includes(segments[0]) ? segments[1] : null;
  } else if (host === "youtu.be") {
    id = page.pathname.split("/").filter(Boolean)[0] ?? null;
  }
  return typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id)
    ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

/**
 * Reconstrói o endereço público de detalhes do item em reprodução usando somente seu identificador.
 * @param {URL} page Aba audível, usada para validar a origem e obter o identificador preferencial.
 * @param {string} canonical Endereço canônico da aba, consultado apenas se faltar identificador no endereço atual.
 */
function primeDetailUrl(page, canonical) {
  if (page.protocol !== "https:" || page.port
      || !["primevideo.com", "www.primevideo.com"].includes(page.hostname)) return null;
  // O catálogo usa IDs de 26 caracteres com zero inicial, além dos identificadores já aceitos.
  const idPattern = /^(?:0[A-Z0-9]{24,25}|B[A-Z0-9]{9}|amzn1\.dv\.gti\.[a-f0-9-]{36})$/i;
  const sources = [page];
  try {
    const url = new URL(canonical);
    if (url.origin === page.origin) sources.push(url);
  } catch {
    // Uma aba sem URL canônica ainda pode informar o item no próprio endereço.
  }
  // Prioriza o item na rota ativa e só examina a página canônica se essa rota não identificar o título.
  for (const source of sources) {
    const segments = source.pathname.split("/");
    const start = segments.findIndex((segment) => ["detail", "watch", "dp"].includes(segment));
    const fromPath = start < 0 ? [] : segments.slice(start + 1, start + 3);
    const id = [...fromPath, source.searchParams.get("gti"), source.searchParams.get("asin")]
      .find((value) => typeof value === "string" && idPattern.test(value));
    if (id) return new URL(`/detail/${id}`, page.origin);
  }
  return null;
}

/**
 * Lê atributos simples de uma tag pública sem executar ou inserir seu HTML em um documento.
 * @param {string} tag Tag meta ou img extraída da página de detalhes.
 */
function publicAttributes(tag) {
  const attributes = Object.create(null);
  // Percorre apenas os atributos da tag, respeitando aspas na URL e no título.
  for (const [, key, doubleQuoted, singleQuoted, bare] of tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/g)) {
    attributes[key.toLowerCase()] = (doubleQuoted ?? singleQuoted ?? bare)
      .replace(/&(amp|quot|apos|#39|#x27);/gi, (_, entity) => {
        switch (entity.toLowerCase()) {
          case "amp": return "&";
          case "quot": return '"';
          default: return "'";
        }
      });
  }
  return attributes;
}

/**
 * Escolhe somente imagens do CDN da Amazon associadas ao título principal da página de detalhes.
 * @param {string} html Conteúdo público limitado pelos bytes da resposta.
 * @param {URL} details Endereço consultado, usado na normalização das URLs.
 */
function primeCatalogImages(html, details) {
  const metadata = new Map();
  const images = [];
  const tags = /<(meta|img)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  // Recolhe os metadados publicados e as imagens com texto alternativo até o fim do HTML limitado.
  for (const [tag, name] of html.matchAll(tags)) {
    const attrs = publicAttributes(tag);
    if (name.toLowerCase() === "meta") {
      const key = attrs.property || attrs.name;
      if (key && attrs.content && !metadata.has(key.toLowerCase())) metadata.set(key.toLowerCase(), attrs.content);
    } else if (attrs.alt && (attrs.src || attrs["data-src"])) {
      images.push(attrs);
    }
  }
  const normalize = (title) => title?.replace(/^\s*prime video\s*:\s*/i, "").trim().toLowerCase() || "";
  const headline = html.match(/<h1\b[^>]*>([\s\S]{1,512}?)<\/h1>/i)?.[1].replace(/<[^>]*>/g, "");
  const titles = new Set([normalize(metadata.get("og:title")), normalize(headline)]
    .filter((title) => title.length >= 4 && title !== "prime video" && title !== "menu"));
  if (!titles.size) return [];
  const values = images.filter(({ alt }) => titles.has(normalize(alt))).slice(0, 3)
    .map((image) => image["data-src"] || image.src);
  values.push(metadata.get("og:image:secure_url"), metadata.get("og:image"));
  return [...new Set(values.map((value) => safeImageUrl(value, details)).filter((value) => {
    if (!value) return false;
    const image = new URL(value);
    return image.protocol === "https:" && !image.port
      && image.hostname === "m.media-amazon.com" && image.pathname.startsWith("/images/");
  }))];
}

/**
 * Obtém a capa da ficha pública do Prime com tempo e tamanho limitados.
 * @param {URL} details Endereço do catálogo reconstruído pelo identificador da mídia.
 */
async function readPrimeCover(details) {
  try {
    const deadline = AbortSignal.timeout(5000);
    const response = await fetch(details.href, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: deadline,
    });
    const body = await boundedBody(response, 3_145_728);
    if (!body || !body.type.startsWith("text/html")) return null;
    // Tenta as imagens da ficha na ordem de associação com o título e para no primeiro JPEG utilizável.
    for (const source of primeCatalogImages(await body.text(), details)) {
      if (deadline.aborted) break;
      const cover = await readImage(source, "cover", deadline);
      if (cover) return cover;
    }
  } catch {
    // O catálogo pode estar temporariamente indisponível ou não oferecer detalhes públicos desse item.
  }
  return null;
}

/**
 * Normaliza alterações de apresentação do mesmo título do Prime.
 * @param {string|undefined} title Título da aba. Retorna vazio quando só identifica o serviço.
 */
function primeTitle(title) {
  const text = (title || "").replace(/^\(\d+\)\s*/, "").trim()
    .replace(/^prime video\s*:\s*|\s*[-–—|]\s*prime video$/gi, "").trim().toLowerCase();
  return text === "prime video" ? "" : text.slice(0, 256);
}

/** Recupera a última capa confirmada sem precisar baixar novamente quando o worker acorda. */
function recentPrimeCover() {
  primeSession ??= api.storage.session?.get(primeSessionKey)
    .then((entries) => entries[primeSessionKey] ?? null).catch(() => null)
    ?? Promise.resolve(null);
  return within(primeSession, 450, null);
}

/**
 * Guarda somente a última capa reduzida e a associação com o título nesta sessão do navegador.
 * @param {object} item Identidade do título validada pelo adaptador do Prime, sem URL de reprodução.
 * @param {string} cover JPEG reduzido que pode ser reutilizado depois que o worker reiniciar.
 */
function savePrimeCover(item, cover) {
  const saved = { ...item, cover };
  primeSession = Promise.resolve(saved);
  void api.storage.session?.set({ [primeSessionKey]: saved }).catch(() => {});
}

/**
 * Mantém a capa do Prime disponível entre atualizações e recupera a consulta em segundo plano.
 * @param {object} tab Aba audível usada para limitar o reaproveitamento ao mesmo título.
 * @param {URL} page URL atual da aba, usada para verificar a origem e localizar o item.
 * @param {string} canonical Página canônica, que pode desaparecer durante a transição do player.
 */
async function primeCatalogCover(tab, page, canonical) {
  if (page.protocol !== "https:" || page.port
      || !["primevideo.com", "www.primevideo.com"].includes(page.hostname)) return null;
  const previous = await recentPrimeCover();
  const remembered = primeTabs.get(tab.id);
  const title = primeTitle(tab.title);
  let details = primeDetailUrl(page, canonical);
  if (!details && title) {
    const match = [remembered, previous].find((entry) => entry?.tab === tab.id
      && entry.title === title && entry.origin === page.origin
      && Date.now() - entry.savedAt < primeSessionLifetime);
    if (match) details = primeDetailUrl(new URL(match.detail), "");
  }
  if (!details) return null;
  const establishedTitle = [remembered, previous].find((entry) => entry?.tab === tab.id
    && entry.detail === details.href && entry.title);
  const item = {
    tab: tab.id, title: title || establishedTitle?.title || "", origin: page.origin,
    detail: details.href, savedAt: Date.now(),
  };
  if (!primeTabs.has(tab.id) && primeTabs.size >= 16) primeTabs.delete(primeTabs.keys().next().value);
  primeTabs.set(tab.id, item);
  if (previous?.detail === details.href && Date.now() - previous.savedAt < primeSessionLifetime) {
    if (item.tab !== previous.tab || item.title !== previous.title) savePrimeCover(item, previous.cover);
    return previous.cover;
  }
  const existing = primeCovers.get(details.href);
  if (existing && (existing.cover || Date.now() - existing.started < 45_000)) return existing.cover;
  if (primeCovers.size >= 16) primeCovers.delete(primeCovers.keys().next().value);
  const pendingCover = { started: Date.now(), cover: null };
  primeCovers.set(details.href, pendingCover);
  void readPrimeCover(details).then((cover) => {
    if (primeCovers.get(details.href) !== pendingCover) return;
    pendingCover.cover = cover;
    if (cover) {
      const current = primeTabs.get(tab.id);
      savePrimeCover(current?.detail === details.href ? current : item, cover);
      schedulePublish();
    }
  });
  return null;
}

/**
 * Consulta a capa da mídia na aba audível e conserva somente a imagem reduzida na extensão.
 * @param {object} tab Aba audível retornada pela API de abas.
 * @param {URL} page URL da aba, usada para validar candidatos e impedir leitura após navegação.
 */
async function mediaArtwork(tab, page) {
  let canonical = "";
  let positionSeconds = null;
  let durationSeconds = null;
  try {
    const [response] = await within(api.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      func: pageArtworkCandidates,
      args: [page.href],
    }), 1_300, []);
    const current = await within(api.tabs.get(tab.id), 700, null);
    if (!current) {
      return { artwork: await primeCatalogCover(tab, page, canonical), positionSeconds, durationSeconds };
    }
    if (!current.audible || current.url !== page.href) {
      return { artwork: null, positionSeconds: null, durationSeconds: null };
    }
    const result = response?.result;
    canonical = typeof result?.canonical === "string" && result.canonical.length <= 4096 ? result.canonical : "";
    positionSeconds = Number.isInteger(result?.positionSeconds) ? result.positionSeconds : null;
    durationSeconds = Number.isInteger(result?.durationSeconds) ? result.durationSeconds : null;
    const favicon = safeImageUrl(tab.favIconUrl, page);
    // A capa publicada pela página vem primeiro; a miniatura do YouTube garante uma capa mesmo sem ela.
    const published = Array.isArray(result?.images) ? result.images.slice(0, 6) : [];
    const candidates = new Set([...published, youtubeThumbnail(page)]
      .map((value) => safeImageUrl(value, page)).filter((url) => url && url !== favicon));
    const deadline = AbortSignal.timeout(2500);
    // Tenta os candidatos em ordem de relevância e encerra assim que uma capa válida for encontrada.
    for (const source of candidates) {
      if (covers.has(source)) return { artwork: covers.get(source), positionSeconds, durationSeconds };
      if (deadline.aborted) break;
      const cover = await readImage(source, "cover", deadline);
      if (cover) {
        if (covers.size >= 16) covers.delete(covers.keys().next().value);
        covers.set(source, cover);
        return { artwork: cover, positionSeconds, durationSeconds };
      }
    }
  } catch {
    // A aba pode ter navegado, sido fechada ou ainda não ter a permissão de capas.
  }
  return { artwork: await primeCatalogCover(tab, page, canonical), positionSeconds, durationSeconds };
}

/**
 * Separa somente os campos utilizados pelo Notch. Mantém abas privadas e páginas internas fora do envio.
 * @param {object} tab Aba audível já identificada pelo navegador.
 * @param {boolean} canUseCache Permissão para obter o ícone pelo cache do navegador.
 * @param {boolean} canReadArtwork Permissão opcional para consultar as capas da aba.
 * @returns {Promise<object|null>} Título curto, hostname, favicon e capa quando disponíveis.
 */
async function audibleTab(tab, canUseCache, canReadArtwork) {
  if (tab.incognito || tab.mutedInfo?.muted) return null;
  let page;
  try { page = new URL(tab.url); } catch { return null; }
  if (page.protocol !== "http:" && page.protocol !== "https:") return null;
  const domain = page.hostname;
  if (!/^[a-z0-9.-]+$/i.test(domain)) return null;
  const title = Array.from((tab.title || domain).trim()).slice(0, 240).join("");
  const [icon, mediaDetails] = await Promise.all([
    faviconData(tab.favIconUrl, page, canUseCache),
    canReadArtwork ? mediaArtwork(tab, page) : null,
  ]);
  const artwork = mediaDetails?.artwork ?? null;
  const current = await api.tabs.get(tab.id).catch(() => null);
  if (!current?.audible || current.mutedInfo?.muted || current.url !== tab.url) return null;
  if (current.title !== tab.title) {
    const stableTitle = primeTitle(tab.title);
    if (!primeDetailUrl(page, "") && (!stableTitle || primeTitle(current.title) !== stableTitle
        || !["primevideo.com", "www.primevideo.com"].includes(domain))) return null;
  }
  const entry = { title, domain, icon, artwork };
  if (Number.isInteger(mediaDetails?.positionSeconds)) entry.positionSeconds = mediaDetails.positionSeconds;
  if (Number.isInteger(mediaDetails?.durationSeconds)) entry.durationSeconds = mediaDetails.durationSeconds;
  return entry;
}

/** Publica as abas audíveis no app local e confirma o estado para o popup. */
async function publish() {
  if (sending) {
    pending = true;
    return;
  }
  sending = true;
  try {
    const { token, client } = await within(api.storage.local.get(["token", "client"]), 1_000, {});
    if (!token || !client) return;
    const tabs = await within(api.tabs.query({ audible: true }), 1_300, null);
    if (!tabs) return;
    const canUseCache = api.runtime.getURL("").startsWith("chrome-extension:")
      && await within(api.permissions.contains({ permissions: ["favicon"] }).catch(() => false), 700, false);
    const canReadArtwork = await within(api.permissions.contains({ permissions: ["scripting"] }).catch(() => false), 700, false);
    const results = await Promise.all(tabs.filter((tab) => !tab.incognito && !tab.mutedInfo?.muted)
      .slice(0, 4).map((tab) => within(audibleTab(tab, canUseCache, canReadArtwork), 6_000, undefined)));
    // Uma leitura incompleta não substitui a última lista válida por dados parciais.
    if (results.includes(undefined)) return;
    const active = results.filter(Boolean);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ client, tabs: active }),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    const connection = response.ok
      ? (active.some((tab) => tab.artwork) ? "artwork-sent"
        : active.some((tab) => tab.icon) ? "favicon-sent" : active.length ? "waiting-icon" : "connected")
      : response.status === 401 ? "invalid-code" : "unavailable";
    void api.storage.local.set({ connection }).catch(() => {});
    // A página costuma publicar a capa alguns segundos depois do áudio: relê logo em vez de esperar o ciclo de 8 s.
    const missing = canReadArtwork && active.some((tab) => !tab.artwork);
    const key = active.map((tab) => `${tab.domain}|${tab.title}`).join("\n");
    if (key !== missingCoverKey) {
      missingCoverKey = key;
      missingCoverTries = 0;
    }
    if (response.ok && missing && missingCoverTries < 4) {
      missingCoverTries += 1;
      setTimeout(schedulePublish, 1_500);
    }
  } catch {
    void api.storage.local.set({ connection: "unavailable" }).catch(() => {});
  } finally {
    sending = false;
    if (pending) {
      pending = false;
      schedulePublish();
    }
  }
}

/** Agrupa eventos de uma mesma atualização de aba antes do envio. */
function schedulePublish() {
  if (timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    void publish();
  }, 200);
}

/** Garante um alarme de recuperação sem reagendá-lo a cada despertar do worker. */
async function resumePublishing() {
  schedulePublish();
  try {
    if (!(await api.alarms.get("tokibi-media"))) {
      await api.alarms.create("tokibi-media", { periodInMinutes: 0.5 });
    }
  } catch {
    // O envio imediato e os eventos de aba também podem reativar as leituras.
  }
}

// Mudanças do navegador acordam o worker. O envio periódico renova o estado durante faixas longas.
api.tabs.onUpdated.addListener((_id, change) => {
  if (["audible", "title", "favIconUrl", "url", "mutedInfo"].some((field) => field in change)) schedulePublish();
});
api.tabs.onRemoved.addListener((id) => {
  primeTabs.delete(id);
  schedulePublish();
});
api.tabs.onActivated.addListener(schedulePublish);
api.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.token) schedulePublish();
});
api.permissions.onAdded.addListener(schedulePublish);
api.permissions.onRemoved.addListener(() => {
  covers.clear();
  primeCovers.clear();
  primeTabs.clear();
  primeSession = undefined;
  void api.storage.session?.remove(primeSessionKey).catch(() => {});
  schedulePublish();
});
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "tokibi-media") schedulePublish();
});
api.runtime.onStartup.addListener(resumePublishing);
api.runtime.onInstalled.addListener(resumePublishing);
setInterval(() => void publish(), 8_000);
void resumePublishing();
