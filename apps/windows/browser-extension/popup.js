const api = globalThis.browser ?? globalThis.chrome;
const field = document.querySelector("#token");
const status = document.querySelector("#status");
const siteIcons = document.querySelector("#site-icons");
const mediaCovers = document.querySelector("#media-covers");
const canRequestCache = api.runtime.getURL("").startsWith("chrome-extension:");
const sitePermission = { origins: ["http://*/*", "https://*/*"] };
const coverPermission = { permissions: ["scripting"], ...sitePermission };
const permission = canRequestCache
  ? { permissions: ["favicon"] }
  : sitePermission;
let savedToken;

/** Exibe o resultado mais recente do pareamento na janela da extensão. */
async function renderStatus() {
  const { token, connection } = await api.storage.local.get(["token", "connection"]);
  savedToken = token;
  field.placeholder = token ? "Já pareado. Preencha só para trocar o código." : "Cole o código da tela Notch";
  const messages = {
    connected: "Conectado. Aguardando áudio de uma aba.",
    "artwork-sent": "A capa da mídia foi enviada ao Top Notch.",
    "favicon-sent": "O favicon da aba foi enviado ao Top Notch.",
    "waiting-icon": "Aba com áudio encontrada. Aguardando o favicon.",
    "invalid-code": "O código expirou. Cole o código atual da tela Notch.",
    unavailable: "Não foi possível alcançar o Tokibi Desktop.",
  };
  status.value = messages[connection] ?? (token ? "Conectando…" : "");
  siteIcons.hidden = !canRequestCache || connection !== "waiting-icon"
    || await api.permissions.contains(sitePermission);
  mediaCovers.hidden = !token || await api.permissions.contains(coverPermission);
}

// Solicita acesso ao cache de ícones quando disponível. O fallback usa a URL que a API de abas oferece.
document.querySelector("#pair").addEventListener("submit", (event) => {
  event.preventDefault();
  const token = field.value.trim() || savedToken;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    status.value = "Cole o código de pareamento da tela Notch.";
    return;
  }
  const withCovers = event.submitter?.value === "covers";
  const requested = withCovers
    ? { origins: sitePermission.origins, permissions: [...(permission.permissions ?? []), "scripting"] }
    : permission;
  void api.permissions.request(requested).then(async (granted) => {
    if (!granted) { status.value = "As permissões escolhidas são necessárias para conectar."; return; }
    const { client } = await api.storage.local.get("client");
    await api.storage.local.set({ client: client ?? crypto.randomUUID(), connection: "pending", token });
    field.value = "";
    await renderStatus();
  }).catch(() => { status.value = "Não foi possível configurar a extensão."; });
});
api.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") void renderStatus();
});
// Só amplia o acesso quando o usuário escolhe a alternativa ao cache.
siteIcons.addEventListener("click", () => {
  void api.permissions.request(sitePermission).then(() => renderStatus()).catch(() => {
    status.value = "Não foi possível solicitar acesso aos ícones dos sites.";
  });
});

// O botão pede acesso uma vez para consultar as capas nas abas audíveis.
mediaCovers.addEventListener("click", () => {
  void api.permissions.request(coverPermission).then(() => renderStatus()).catch(() => {
    status.value = "Não foi possível solicitar acesso às capas.";
  });
});
void renderStatus();
