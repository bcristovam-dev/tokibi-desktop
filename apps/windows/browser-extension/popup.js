const api = globalThis.browser ?? globalThis.chrome;
const pairEndpoint = "http://127.0.0.1:14781/v1/pair";
const field = document.querySelector("#token");
const statusOutput = document.querySelector("#status");
const statusPill = document.querySelector("#status-pill");
const statusPillText = document.querySelector("#status-pill-text");
const statusTitle = document.querySelector("#status-title");
const statusDetail = document.querySelector("#status-detail");
const syncActions = document.querySelector("#sync-actions");
const syncButton = document.querySelector("#sync-now");
const includeCovers = document.querySelector("#include-covers");
const siteIcons = document.querySelector("#site-icons");
const iconsBadge = document.querySelector("#icons-badge");
const mediaCovers = document.querySelector("#media-covers");
const coversBadge = document.querySelector("#covers-badge");

const canRequestCache = api.runtime.getURL("").startsWith("chrome-extension:");
const sitePermission = { origins: ["http://*/*", "https://*/*"] };
const coverPermission = { permissions: ["scripting"], ...sitePermission };
const iconPermission = canRequestCache ? { permissions: ["favicon"] } : sitePermission;

let savedToken;
let pairingActive = false;
let pairingCancelled = false;

/** Gera um desafio aleatório de 256 bits em base64 URL-safe para o pareamento rápido. */
function randomChallenge() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/**
 * Solicita as permissões correspondentes à escolha atual sem duplicar pedidos já concedidos.
 * @param {boolean} withCovers Indica se a sincronização deve pedir leitura de capas das abas.
 */
async function requestChosenPermissions(withCovers) {
  const requested = withCovers
    ? { origins: sitePermission.origins, permissions: [...(iconPermission.permissions ?? []), "scripting"] }
    : iconPermission;
  return api.permissions.request(requested);
}

/** Atualiza selos de permissão, cartão principal e estado da conexão no popup. */
async function renderStatus() {
  const { token, connection } = await api.storage.local.get(["token", "connection"]);
  savedToken = token;

  const hasIcons = (canRequestCache && await api.permissions.contains(iconPermission))
    || await api.permissions.contains(sitePermission);
  const hasCovers = await api.permissions.contains(coverPermission);

  iconsBadge.hidden = !hasIcons;
  siteIcons.hidden = hasIcons;
  coversBadge.hidden = !hasCovers;
  mediaCovers.hidden = hasCovers;
  includeCovers.checked = hasCovers || includeCovers.checked;

  const isPaired = Boolean(token) && connection !== "invalid-code";
  syncActions.dataset.paired = String(isPaired);

  if (pairingActive) {
    statusPill.dataset.tone = "warn";
    statusPillText.textContent = "Autorizar";
    statusTitle.textContent = "Confirme no Tokibi Desktop";
    statusDetail.textContent = "Clique em Permitir conexão na janela do Tokibi Desktop.";
    syncButton.disabled = true;
    syncButton.textContent = "Aguardando confirmação…";
    return;
  }

  syncButton.disabled = false;
  if (!token) {
    statusPill.dataset.tone = "neutral";
    statusPillText.textContent = "Desconectado";
    statusTitle.textContent = "Sincronize com o Tokibi Desktop";
    statusDetail.textContent = "Conecte com um clique para enviar ícone e capa das abas com áudio.";
    syncButton.textContent = "Conectar com 1 clique";
    return;
  }

  const states = {
    connected: {
      tone: "ok",
      pill: "Conectado",
      title: "Conectado ao Tokibi Desktop",
      detail: "Aguardando áudio de uma aba para enviar ao Top Notch.",
    },
    "artwork-sent": {
      tone: "ok",
      pill: "Enviando",
      title: "Capa e ícone em transmissão",
      detail: "A mídia desta aba já está sincronizada com o Top Notch.",
    },
    "favicon-sent": {
      tone: "ok",
      pill: "Enviando",
      title: "Favicon da aba enviado",
      detail: "A origem da mídia aparece no Top Notch e no widget da barra.",
    },
    "waiting-icon": {
      tone: "warn",
      pill: "Permissão",
      title: "Aba com áudio detectada",
      detail: "Ative Ícones dos sites abaixo se o favicon não aparecer.",
    },
    "invalid-code": {
      tone: "err",
      pill: "Expirado",
      title: "Sincronização expirada",
      detail: "Clique abaixo para reconectar ao Tokibi Desktop em 1 clique.",
    },
    unavailable: {
      tone: "err",
      pill: "Offline",
      title: "Tokibi Desktop não respondeu",
      detail: "Abra o Tokibi Desktop e tente reconectar.",
    },
  };

  const view = states[connection] ?? {
    tone: "warn",
    pill: "Conectando",
    title: "Conectando ao Tokibi Desktop…",
    detail: "Confirmando comunicação local em 127.0.0.1.",
  };
  statusPill.dataset.tone = view.tone;
  statusPillText.textContent = view.pill;
  statusTitle.textContent = view.title;
  statusDetail.textContent = view.detail;
  syncButton.textContent = connection === "invalid-code" || connection === "unavailable"
    ? "Reconectar com 1 clique"
    : "Ressincronizar";
}

/** Executa um único pedido `/v1/pair` e retorna o status HTTP e o JSON quando presente. */
async function sendPairRequest(client, challenge) {
  const response = await fetch(pairEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client, challenge }),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  return { status: response.status, data };
}

/** Fluxo principal de sincronização em 1 clique entre extensão e Tokibi Desktop. */
async function startOneClickSync() {
  if (pairingActive) return;
  statusOutput.value = "";
  const granted = await requestChosenPermissions(includeCovers.checked).catch(() => false);
  if (!granted) {
    statusOutput.value = "Autorize as permissões para conectar com o Tokibi.";
    return;
  }

  const stored = await api.storage.local.get("client");
  const client = stored.client ?? crypto.randomUUID();
  const challenge = randomChallenge();
  pairingActive = true;
  pairingCancelled = false;
  await renderStatus();

  try {
    // Tenta até 50 vezes (~55 s) enquanto o usuário confirma no app, ou conclui de primeira se a janela estiver aberta.
    for (let attempt = 0; attempt < 50; attempt++) {
      if (pairingCancelled) return;
      const result = await sendPairRequest(client, challenge);
      if (result.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(result.data?.token || "")) {
        await api.storage.local.set({ client, token: result.data.token, connection: "pending" });
        statusOutput.value = "Sincronizado com o Tokibi Desktop.";
        return;
      }
      if (result.status === 403) {
        statusOutput.value = "Solicitação recusada no Tokibi Desktop.";
        return;
      }
      if (result.status !== 202) {
        statusOutput.value = "Não foi possível sincronizar agora.";
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    statusOutput.value = "Tempo esgotado aguardando confirmação no Tokibi Desktop.";
  } catch {
    statusOutput.value = "Abra o Tokibi Desktop para sincronizar.";
  } finally {
    pairingActive = false;
    await renderStatus();
  }
}

syncButton.addEventListener("click", () => { void startOneClickSync(); });

document.querySelector("#pair").addEventListener("submit", (event) => {
  event.preventDefault();
  const token = field.value.trim() || savedToken;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    statusOutput.value = "Cole o código de 43 caracteres da tela Notch.";
    return;
  }
  void requestChosenPermissions(includeCovers.checked).then(async (granted) => {
    if (!granted) {
      statusOutput.value = "As permissões escolhidas são necessárias para conectar.";
      return;
    }
    const { client } = await api.storage.local.get("client");
    await api.storage.local.set({ client: client ?? crypto.randomUUID(), connection: "pending", token });
    field.value = "";
    statusOutput.value = "Código salvo.";
    await renderStatus();
  }).catch(() => { statusOutput.value = "Não foi possível configurar a extensão."; });
});

siteIcons.addEventListener("click", () => {
  void api.permissions.request(sitePermission).then(() => renderStatus()).catch(() => {
    statusOutput.value = "Não foi possível solicitar acesso aos ícones dos sites.";
  });
});

mediaCovers.addEventListener("click", () => {
  void api.permissions.request(coverPermission).then(() => renderStatus()).catch(() => {
    statusOutput.value = "Não foi possível solicitar acesso às capas.";
  });
});

api.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") void renderStatus();
});

window.addEventListener("unload", () => { pairingCancelled = true; });
void renderStatus();
