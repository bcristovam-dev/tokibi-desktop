import { invoke, isTauri } from "@tauri-apps/api/core";

/** Preferências de aprendizado e execução retornadas pelo Core Rust. */
interface LearningConfig {
  enabled: boolean;
  captureActiveAppName: boolean;
  retentionDays: number;
  hotkey: string;
  authMode: string;
  provider: string;
  modelId: string;
}

/** Fato resumido da rotina salvo em `routine_memory.json`. */
interface RoutineFact {
  id: string;
  category: string;
  summary: string;
  confidence: number;
  timeWindow: string;
}

/** Estado de chave por provedor no Cofre do Windows. */
interface ProviderStatus {
  provider: string;
  configured: boolean;
}

/** Modelo disponível retornado pelo conector da conta autenticada. */
interface ModelOption {
  id: string;
  label: string;
}

/** Estado de cada conector por assinatura CLI oficial ou Ollama local. */
interface HookStatus {
  id: string;
  label: string;
  installed: boolean;
  ready: boolean;
  detail: string;
  models: string[];
  modelOptions?: ModelOption[];
  defaultModel?: string | null;
}

/** Estado resumido do sidecar Python (`TokibiAgentHost`). */
interface AgentHostStatus {
  sidecarFound: boolean;
  sidecarKind: string;
  authMode: string;
  authReady: boolean;
  activePhase: string;
  hotkey: string;
  provider: string;
  modelId: string;
}

/** Snapshot completo entregue por `agent_memory_list`. */
interface AgentMemorySnapshot {
  memory: {
    learningConfig: LearningConfig;
    facts: RoutineFact[];
  };
  hostStatus: AgentHostStatus;
  providers: ProviderStatus[];
  hooks: HookStatus[];
}

const DEFAULT_MODELS: Record<string, string> = {
  gemini: "gemini-2.5-flash",
  anthropic: "claude-3-5-sonnet-latest",
  openai: "gpt-5.2-codex",
  ollama: "llama3.2",
};

type ModelBrand = "gemini" | "anthropic" | "openai" | "ollama";

interface ModelVariant {
  id: string;
  label: string;
  fullLabel: string;
}

interface ModelFamilyGroup {
  key: string;
  familyName: string;
  brand: ModelBrand;
  indented: boolean;
  variants: ModelVariant[];
}

/** Ordem decrescente de raciocínio para padronizar submenus de variantes. */
const TIER_SORT_ORDER: Record<string, number> = {
  xhigh: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** Lista sugerida de modelos quando o usuário escolhe autenticação por chave de API. */
const API_KEY_MODELS: Record<string, ModelOption[]> = {
  gemini: [
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  ],
  anthropic: [
    { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5" },
    { id: "claude-3-5-sonnet-latest", label: "Claude 3.5 Sonnet" },
    { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet" },
  ],
  openai: [
    { id: "gpt-4o", label: "GPT-4o" },
    { id: "gpt-4.1", label: "GPT-4.1" },
    { id: "o3-mini", label: "o3-mini" },
  ],
};

/** Metadados visuais fixos para cada conector oficial exibido em Ajustes. */
const HOOK_VISUALS: Record<string, { title: string; subtitle: string; readyDetail: string; brand: ModelBrand }> = {
  gemini: {
    title: "Google Gemini",
    subtitle: "Antigravity CLI",
    readyDetail: "Conta pessoal autenticada e pronta para tarefas e chat.",
    brand: "gemini",
  },
  openai: {
    title: "OpenAI ChatGPT",
    subtitle: "Codex CLI · Plus/Pro",
    readyDetail: "Assinatura autenticada via CLI oficial sem consumir chave de API.",
    brand: "openai",
  },
  ollama: {
    title: "Ollama Local",
    subtitle: "100% offline",
    readyDetail: "Instância local respondendo em 127.0.0.1:11434 sem nuvem.",
    brand: "ollama",
  },
};

/** Caminhos SVG oficiais (Simple Icons, viewBox 0 0 24 24) das marcas suportadas. */
const BRAND_SVG_PATHS: Record<ModelBrand, string> = {
  gemini:
    "M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81",
  openai:
    "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z",
  ollama:
    "M16.361 10.26a.894.894 0 0 0-.558.47l-.072.148.001.207c0 .193.004.217.059.353.076.193.152.312.291.448.24.238.51.3.872.205a.86.86 0 0 0 .517-.436.752.752 0 0 0 .08-.498c-.064-.453-.33-.782-.724-.897a1.06 1.06 0 0 0-.466 0zm-9.203.005c-.305.096-.533.32-.65.639a1.187 1.187 0 0 0-.06.52c.057.309.31.59.598.667.362.095.632.033.872-.205.14-.136.215-.255.291-.448.055-.136.059-.16.059-.353l.001-.207-.072-.148a.894.894 0 0 0-.565-.472 1.02 1.02 0 0 0-.474.007Zm4.184 2c-.131.071-.223.25-.195.383.031.143.157.288.353.407.105.063.112.072.117.136.004.038-.01.146-.029.243-.02.094-.036.194-.036.222.002.074.07.195.143.253.064.052.076.054.255.059.164.005.198.001.264-.03c.169-.082.212-.234.15-.525-.052-.243-.042-.28.087-.355.137-.08.281-.219.324-.314a.365.365 0 0 0-.175-.48.394.394 0 0 0-.181-.033c-.126 0-.207.03-.355.124l-.085.053-.053-.032c-.219-.13-.259-.145-.391-.143a.396.396 0 0 0-.193.032zm.39-2.195c-.373.036-.475.05-.654.086-.291.06-.68.195-.951.328-.94.46-1.589 1.226-1.787 2.114-.04.176-.045.234-.045.53 0 .294.005.357.043.524.264 1.16 1.332 2.017 2.714 2.173.3.033 1.596.033 1.896 0 1.11-.125 2.064-.727 2.493-1.571.114-.226.169-.372.22-.602.039-.167.044-.23.044-.523 0-.297-.005-.355-.045-.531-.288-1.29-1.539-2.304-3.072-2.497a6.873 6.873 0 0 0-.855-.031zm.645.937a3.283 3.283 0 0 1 1.44.514c.223.148.537.458.671.662.166.251.26.508.303.82.02.143.01.251-.043.482-.08.345-.332.705-.672.957a3.115 3.115 0 0 1-.689.348c-.382.122-.632.144-1.525.138-.582-.006-.686-.01-.853-.042-.57-.107-1.022-.334-1.35-.68-.264-.28-.385-.535-.45-.946-.03-.192.025-.509.137-.776.136-.326.488-.73.836-.963.403-.269.934-.46 1.422-.512.187-.02.586-.02.773-.002zm-5.503-11a1.653 1.653 0 0 0-.683.298C5.617.74 5.173 1.666 4.985 2.819c-.07.436-.119 1.04-.119 1.503 0 .544.064 1.24.155 1.721.02.107.031.202.023.208a8.12 8.12 0 0 1-.187.152 5.324 5.324 0 0 0-.949 1.02 5.49 5.49 0 0 0-.94 2.339 6.625 6.625 0 0 0-.023 1.357c.091.78.325 1.438.727 2.04l.13.195-.037.064c-.269.452-.498 1.105-.605 1.732-.084.496-.095.629-.095 1.294 0 .67.009.803.088 1.266.095.555.288 1.143.503 1.534.071.128.243.393.264.407.007.003-.014.067-.046.141a7.405 7.405 0 0 0-.548 1.873c-.062.417-.071.552-.071.991 0 .56.031.832.148 1.279L3.42 24h1.478l-.05-.091c-.297-.552-.325-1.575-.068-2.597.117-.472.25-.819.498-1.296l.148-.29v-.177c0-.165-.003-.184-.057-.293a.915.915 0 0 0-.194-.25 1.74 1.74 0 0 1-.385-.543c-.424-.92-.506-2.286-.208-3.451.124-.486.329-.918.544-1.154a.787.787 0 0 0 .223-.531c0-.195-.07-.355-.224-.522a3.136 3.136 0 0 1-.817-1.729c-.14-.96.114-2.005.69-2.834.563-.814 1.353-1.336 2.237-1.475.199-.033.57-.028.776.01.226.04.367.028.512-.041.179-.085.268-.19.374-.431.093-.215.165-.333.36-.576.234-.29.46-.489.822-.729.413-.27.884-.467 1.352-.561.17-.035.25-.04.569-.04.319 0 .398.005.569.04a4.07 4.07 0 0 1 1.914.997c.117.109.398.457.488.602.034.057.095.177.132.267.105.241.195.346.374.43.14.068.286.082.503.045.343-.058.607-.053.943.016 1.144.23 2.14 1.173 2.581 2.437.385 1.108.276 2.267-.296 3.153-.097.15-.193.27-.333.419-.301.322-.301.722-.001 1.053.493.539.801 1.866.708 3.036-.062.772-.26 1.463-.533 1.854a2.096 2.096 0 0 1-.224.258.916.916 0 0 0-.194.25c-.054.109-.057.128-.057.293v.178l.148.29c.248.476.38.823.498 1.295.253 1.008.231 2.01-.059 2.581a.845.845 0 0 0-.044.098c0 .006.329.009.732.009h.73l.02-.074.036-.134c.019-.076.057-.3.088-.516.029-.217.029-1.016 0-1.258-.11-.875-.295-1.57-.597-2.226-.032-.074-.053-.138-.046-.141.008-.005.057-.074.108-.152.376-.569.607-1.284.724-2.228.031-.26.031-1.378 0-1.628-.083-.645-.182-1.082-.348-1.525a6.083 6.083 0 0 0-.329-.7l-.038-.064.131-.194c.402-.604.636-1.262.727-2.04a6.625 6.625 0 0 0-.024-1.358 5.512 5.512 0 0 0-.939-2.339 5.325 5.325 0 0 0-.95-1.02 8.097 8.097 0 0 1-.186-.152.692.692 0 0 1 .023-.208c.208-1.087.201-2.443-.017-3.503-.19-.924-.535-1.658-.98-2.082-.354-.338-.716-.482-1.15-.455-.996.059-1.8 1.205-2.116 3.01a6.805 6.805 0 0 0-.097.726c0 .036-.007.066-.015.066a.96.96 0 0 1-.149-.078A4.857 4.857 0 0 0 12 3.03c-.832 0-1.687.243-2.456.698a.958.958 0 0 1-.148.078c-.008 0-.015-.03-.015-.066a6.71 6.71 0 0 0-.097-.725C8.997 1.392 8.337.319 7.46.048a2.096 2.096 0 0 0-.585-.041Zm.293 1.402c.248.197.523.759.682 1.388.03.113.06.244.069.292.007.047.026.152.041.233.067.365.098.76.102 1.24l.002.475-.12.175-.118.178h-.278c-.324 0-.646.041-.954.124l-.238.06c-.033.007-.038-.003-.057-.144a8.438 8.438 0 0 1 .016-2.323c.124-.788.413-1.501.696-1.711.067-.05.079-.049.157.013zm9.825-.012c.17.126.358.46.498.888.28.854.36 2.028.212 3.145-.019.14-.024.151-.057.144l-.238-.06a3.693 3.693 0 0 0-.954-.124h-.278l-.119-.178-.119-.175.002-.474c.004-.669.066-1.19.214-1.772.157-.623.434-1.185.68-1.382.078-.062.09-.063.159-.012z",
  anthropic:
    "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z",
};

let svgGradientCounter = 0;

/**
 * Infere a marca visual do modelo a partir do slug e rótulo para exibir o ícone correspondente.
 * @param id Identificador técnico do modelo.
 * @param label Nome legível retornado pelo CLI ou lista curada.
 * @param fallbackProvider Provedor ativo quando o nome não identifica outra família.
 */
function inferModelBrand(id: string, label: string, fallbackProvider: string): ModelBrand {
  const lowerId = id.toLowerCase();
  const lowerLabel = label.toLowerCase();
  if (lowerId.startsWith("claude") || lowerLabel.includes("claude")) return "anthropic";
  if (lowerId.startsWith("gemini") || lowerLabel.includes("gemini") || lowerLabel.includes("orchestrator")) {
    return "gemini";
  }
  if (lowerId.startsWith("gpt-") || lowerId.startsWith("o3") || lowerId.startsWith("o4") || lowerLabel.includes("gpt")) {
    return "openai";
  }
  if (fallbackProvider === "anthropic" || fallbackProvider === "openai" || fallbackProvider === "ollama") {
    return fallbackProvider;
  }
  return "gemini";
}

/**
 * Cria o ícone vetorial oficial da marca (Google Gemini, OpenAI, Ollama ou Claude).
 * @param brand Marca oficial associada ao card ou modelo.
 */
function createModelBrandIcon(brand: ModelBrand): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", BRAND_SVG_PATHS[brand]);

  if (brand === "gemini") {
    const gradId = `tokibi-gemini-grad-${++svgGradientCounter}`;
    const defs = document.createElementNS(ns, "defs");
    const grad = document.createElementNS(ns, "linearGradient");
    grad.setAttribute("id", gradId);
    grad.setAttribute("x1", "15%");
    grad.setAttribute("y1", "85%");
    grad.setAttribute("x2", "85%");
    grad.setAttribute("y2", "15%");

    const stops: Array<[string, string]> = [
      ["0%", "#1BA1E3"],
      ["45%", "#5489D6"],
      ["78%", "#9B72CB"],
      ["100%", "#D96570"],
    ];
    for (const [offset, color] of stops) {
      const stop = document.createElementNS(ns, "stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      grad.append(stop);
    }
    defs.append(grad);
    svg.append(defs);
    path.setAttribute("fill", `url(#${gradId})`);
  } else if (brand === "anthropic") {
    path.setAttribute("fill", "#D97757");
  } else if (brand === "openai") {
    path.setAttribute("fill", "#F3F1EC");
  } else {
    path.setAttribute("fill", "#F4F1EB");
  }

  svg.append(path);
  return svg;
}

interface ComboBoxOption {
  value: string;
  label: string;
  tag?: string;
  brand?: ModelBrand;
  strokePath?: string;
}

const HOTKEY_COMBO_OPTIONS: ComboBoxOption[] = [
  {
    value: "alt-space",
    label: "Alt + Space",
    tag: "Recomendado",
    strokePath: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7zm4 4h2m3 0h3M8 15h8",
  },
  {
    value: "ctrl-shift-space",
    label: "Ctrl + Shift + Space",
    tag: "Alternativo",
    strokePath: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7zm4 4h2m3 0h3M8 15h8",
  },
];

const AUTH_MODE_COMBO_OPTIONS: ComboBoxOption[] = [
  {
    value: "subscription",
    label: "Assinatura / Local",
    tag: "Hooks CLI + Ollama",
    strokePath: "M12 3l7 3v5.5c0 4.6-3 7.9-7 9.5-4-1.6-7-4.9-7-9.5V6l7-3zm-2.5 9l1.8 1.8 3.7-3.8",
  },
  {
    value: "api_key",
    label: "Chave de API",
    tag: "Cofre do Windows",
    strokePath: "M14.5 9.5a4.5 4.5 0 1 0-3.3 4.3L8.8 16.2V19h2.6l1.1-1.1v-1.4h1.4l.9-.9a4.5 4.5 0 0 0-.3-6.1z",
  },
];

const PROVIDER_COMBO_OPTIONS: ComboBoxOption[] = [
  { value: "gemini", label: "Google Gemini", tag: "Antigravity CLI", brand: "gemini" },
  { value: "openai", label: "OpenAI Codex", tag: "ChatGPT Plus/Pro", brand: "openai" },
  { value: "ollama", label: "Ollama Local", tag: "Offline · sem chave", brand: "ollama" },
  { value: "anthropic", label: "Anthropic Claude", tag: "Somente Chave", brand: "anthropic" },
];

/**
 * Cria ícone SVG vetorial com traço fino para opções de atalho e autenticação.
 * @param pathData Caminho SVG no grid 24x24.
 */
function createOutlineOptionIcon(pathData: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", pathData);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

/** Cria o ícone apropriado para cada item de combo-box (marca oficial ou traço). */
function renderComboOptionIcon(opt: ComboBoxOption): SVGSVGElement {
  if (opt.brand) return createModelBrandIcon(opt.brand);
  return createOutlineOptionIcon(opt.strokePath ?? "M12 6v12M6 12h12");
}

/**
 * Posiciona um popover flutuante acima ou abaixo do gatilho dentro dos limites visíveis da janela.
 * @param trigger Botão gatilho clicado pelo usuário.
 * @param popover Elemento popover já preenchido.
 * @param maxWidth Largura máxima desejada em pixels.
 */
function positionFloatingPopover(trigger: HTMLElement, popover: HTMLElement, maxWidth: number): void {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(maxWidth, Math.max(rect.width, 256), window.innerWidth - 24);
  popover.style.width = `${Math.round(width)}px`;

  const measuredHeight = popover.offsetHeight || 220;
  const spaceBelow = window.innerHeight - rect.bottom - 12;
  const openAbove = spaceBelow < Math.min(measuredHeight, 260) && rect.top > spaceBelow;
  const top = openAbove
    ? Math.max(12, rect.top - measuredHeight - 6)
    : Math.min(window.innerHeight - measuredHeight - 12, rect.bottom + 6);
  const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));

  popover.style.top = `${Math.round(top)}px`;
  popover.style.left = `${Math.round(left)}px`;
}

interface ComboBoxController {
  getValue: () => string;
  setValue: (nextValue: string) => void;
  close: () => void;
  reposition: () => void;
  contains: (target: Node | null) => boolean;
}

/**
 * Liga um combo-box personalizado com ícone SVG, texto principal, subtítulo e menu flutuante acessível.
 * @param config Identificador de prefixo DOM, opções, valor inicial e callbacks.
 */
function bindComboBox(config: {
  prefix: string;
  options: ComboBoxOption[];
  initialValue: string;
  onBeforeOpen: () => void;
  onChange: (value: string) => void;
}): ComboBoxController | null {
  const picker = document.querySelector<HTMLElement>(`#${config.prefix}-picker`);
  const trigger = document.querySelector<HTMLButtonElement>(`#${config.prefix}-trigger`);
  const iconEl = document.querySelector<HTMLElement>(`#${config.prefix}-trigger-icon`);
  const nameEl = document.querySelector<HTMLElement>(`#${config.prefix}-trigger-name`);
  const tagEl = document.querySelector<HTMLElement>(`#${config.prefix}-trigger-tag`);
  const popover = document.querySelector<HTMLElement>(`#${config.prefix}-popover`);

  if (!picker || !trigger || !iconEl || !nameEl || !tagEl || !popover) {
    return null;
  }

  let selectedValue = config.initialValue;
  let open = false;

  const syncTrigger = () => {
    const active = config.options.find((opt) => opt.value === selectedValue) ?? config.options[0];
    if (!active) return;
    iconEl.innerHTML = "";
    iconEl.append(renderComboOptionIcon(active));
    nameEl.textContent = active.label;
    tagEl.textContent = active.tag ?? "";
    tagEl.hidden = !active.tag;
  };

  const close = () => {
    if (!open) return;
    open = false;
    popover.hidden = true;
    popover.innerHTML = "";
    trigger.setAttribute("aria-expanded", "false");
  };

  const openMenu = () => {
    config.onBeforeOpen();
    open = true;
    trigger.setAttribute("aria-expanded", "true");
    popover.innerHTML = "";
    popover.hidden = false;

    const list = document.createElement("ul");
    list.className = "agent-combo-list";
    // Popula cada opção do combo-box com ícone SVG, rótulo e descrição secundária.
    for (const opt of config.options) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "agent-combo-option";
      btn.setAttribute("role", "option");
      const isSelected = opt.value === selectedValue;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.dataset.selected = String(isSelected);

      const iconWrap = document.createElement("span");
      iconWrap.className = "model-picker-brand";
      iconWrap.append(renderComboOptionIcon(opt));

      const copy = document.createElement("span");
      copy.className = "agent-combo-option-copy";
      const strong = document.createElement("strong");
      strong.textContent = opt.label;
      copy.append(strong);
      if (opt.tag) {
        const small = document.createElement("small");
        small.textContent = opt.tag;
        copy.append(small);
      }

      btn.append(iconWrap, copy);
      if (isSelected) {
        const check = document.createElement("span");
        check.className = "model-family-check";
        check.textContent = "✓";
        btn.append(check);
      }

      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        selectedValue = opt.value;
        syncTrigger();
        close();
        config.onChange(opt.value);
      });

      li.append(btn);
      list.append(li);
    }

    popover.append(list);
    positionFloatingPopover(trigger, popover, 292);
  };

  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    if (open) {
      close();
    } else {
      openMenu();
    }
  });

  syncTrigger();

  return {
    getValue: () => selectedValue,
    setValue: (nextValue: string) => {
      selectedValue = nextValue;
      syncTrigger();
      if (open) openMenu();
    },
    close,
    reposition: () => {
      if (open) positionFloatingPopover(trigger, popover, 292);
    },
    contains: (target: Node | null) =>
      Boolean(target && (picker.contains(target) || popover.contains(target))),
  };
}

/**
 * Agrupa opções planas de modelos em famílias + variantes (ex.: `Gemini 4 Hydrogen` -> `XHigh/High/Medium/Low`).
 * @param options Modelos liberados retornados pelo conector ou curadoria.
 * @param provider Provedor ativo para fallback visual.
 */
function groupModelOptions(options: ModelOption[], provider: string): ModelFamilyGroup[] {
  const ollamaTagCounts = new Map<string, number>();
  if (provider === "ollama") {
    for (const opt of options) {
      const idx = opt.id.indexOf(":");
      if (idx > 0) {
        const base = opt.id.slice(0, idx);
        ollamaTagCounts.set(base, (ollamaTagCounts.get(base) ?? 0) + 1);
      }
    }
  }

  const groups: ModelFamilyGroup[] = [];
  const byKey = new Map<string, ModelFamilyGroup>();

  // Mantém a ordem original das famílias enquanto reúne variantes sob a mesma base.
  for (const opt of options) {
    const brand = inferModelBrand(opt.id, opt.label, provider);
    const parenMatch = /^(.+?)\s*\(([^)]+)\)$/.exec(opt.label.trim());

    let familyName = opt.label.trim() || opt.id;
    let variantLabel = "";

    if (parenMatch) {
      familyName = parenMatch[1].trim();
      variantLabel = parenMatch[2].trim();
    } else if (provider === "ollama" && opt.id.includes(":")) {
      const idx = opt.id.indexOf(":");
      const base = opt.id.slice(0, idx);
      const tag = opt.id.slice(idx + 1);
      if ((ollamaTagCounts.get(base) ?? 0) > 1) {
        familyName = base;
        variantLabel = tag;
      } else {
        familyName = opt.label.replace(/:latest$/i, "");
      }
    }

    const key = `${brand}:${familyName.toLowerCase()}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        familyName,
        brand,
        indented: familyName.toLowerCase() === "orchestrator",
        variants: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }

    group.variants.push({
      id: opt.id,
      label: variantLabel,
      fullLabel: opt.label,
    });
  }

  // Ordena níveis de raciocínio padrão (XHigh -> High -> Medium -> Low) preservando outros nomes.
  for (const group of groups) {
    if (group.variants.length > 1) {
      group.variants.sort((a, b) => {
        const rankA = TIER_SORT_ORDER[a.label.toLowerCase()];
        const rankB = TIER_SORT_ORDER[b.label.toLowerCase()];
        if (rankA !== undefined && rankB !== undefined) return rankA - rankB;
        if (rankA !== undefined) return -1;
        if (rankB !== undefined) return 1;
        return 0;
      });
    }
  }

  return groups;
}

/**
 * Configura provedor, hooks, cofre e memória do agente Windows-Use, além do atalho global em Ajustes → Notch.
 * @param announce Callback da janela principal para anunciar alterações na região acessível.
 */
export function setupAgentSettings(announce: (message: string) => void): void {
  const sidecarBadge = document.querySelector<HTMLElement>("#agent-sidecar-badge");
  const modelPicker = document.querySelector<HTMLElement>("#agent-model-picker");
  const modelTrigger = document.querySelector<HTMLButtonElement>("#agent-model-trigger");
  const modelTriggerIcon = document.querySelector<HTMLElement>("#agent-model-trigger-icon");
  const modelTriggerName = document.querySelector<HTMLElement>("#agent-model-trigger-name");
  const modelTriggerTier = document.querySelector<HTMLElement>("#agent-model-trigger-tier");
  const modelPopover = document.querySelector<HTMLElement>("#agent-model-popover");
  const modelInput = document.querySelector<HTMLInputElement>("#agent-model-input");
  const hooksBox = document.querySelector<HTMLElement>("#agent-hooks-box");
  const hooksList = document.querySelector<HTMLUListElement>("#agent-hooks-list");
  const hooksRefreshBtn = document.querySelector<HTMLButtonElement>("#agent-hooks-refresh-btn");
  const keyBox = document.querySelector<HTMLElement>("#agent-key-box");
  const keyInput = document.querySelector<HTMLInputElement>("#agent-api-key-input");
  const keyStatus = document.querySelector<HTMLElement>("#agent-key-status");
  const saveKeyBtn = document.querySelector<HTMLButtonElement>("#agent-save-key-btn");
  const clearKeyBtn = document.querySelector<HTMLButtonElement>("#agent-clear-key-btn");
  const learningToggle = document.querySelector<HTMLButtonElement>("#agent-learning-toggle");
  const appCaptureToggle = document.querySelector<HTMLButtonElement>("#agent-app-capture-toggle");
  const factForm = document.querySelector<HTMLFormElement>("#agent-add-fact-form");
  const factInput = document.querySelector<HTMLInputElement>("#agent-new-fact-input");
  const factsList = document.querySelector<HTMLUListElement>("#agent-facts-list");
  const clearAllBtn = document.querySelector<HTMLButtonElement>("#agent-clear-memory-btn");

  if (!sidecarBadge || !modelPicker || !modelTrigger ||
    !modelTriggerIcon || !modelTriggerName || !modelTriggerTier || !modelPopover || !modelInput ||
    !hooksBox || !hooksList || !hooksRefreshBtn || !keyBox || !keyInput || !keyStatus ||
    !saveKeyBtn || !clearKeyBtn || !learningToggle || !appCaptureToggle ||
    !factForm || !factInput || !factsList || !clearAllBtn) {
    return;
  }

  let currentConfig: LearningConfig = {
    enabled: true,
    captureActiveAppName: false,
    retentionDays: 90,
    hotkey: "alt-space",
    authMode: "subscription",
    provider: "gemini",
    modelId: "gemini-2.5-flash",
  };
  let providerStatuses: ProviderStatus[] = [];
  let hookStatuses: HookStatus[] = [];
  let currentGroups: ModelFamilyGroup[] = [];
  let currentHasDetected = false;
  let currentTotalOptions = 0;
  let menuOpen = false;
  let openSubmenuKey: string | null = null;
  let submenuCloseTimer: number | null = null;
  let activeSubmenuEl: HTMLElement | null = null;

  const comboControllers: ComboBoxController[] = [];

  /** Fecha os demais seletores abertos antes de exibir o menu atual. */
  function closeOtherMenus(except?: ComboBoxController | "model"): void {
    if (except !== "model") {
      closeModelMenu();
    }
    for (const ctrl of comboControllers) {
      if (ctrl !== except) ctrl.close();
    }
  }

  const hotkeyCombo = bindComboBox({
    prefix: "agent-hotkey",
    options: HOTKEY_COMBO_OPTIONS,
    initialValue: currentConfig.hotkey,
    onBeforeOpen: () => closeOtherMenus(hotkeyCombo ?? undefined),
    onChange: (hotkey) => {
      currentConfig = { ...currentConfig, hotkey };
      void saveConfig();
    },
  });

  const authModeCombo = bindComboBox({
    prefix: "agent-auth-mode",
    options: AUTH_MODE_COMBO_OPTIONS,
    initialValue: currentConfig.authMode,
    onBeforeOpen: () => closeOtherMenus(authModeCombo ?? undefined),
    onChange: (authMode) => {
      currentConfig = { ...currentConfig, authMode };
      syncAuthPanels();
      syncModelSelector("preferDefault");
      void saveConfig();
    },
  });

  const providerCombo = bindComboBox({
    prefix: "agent-provider",
    options: PROVIDER_COMBO_OPTIONS,
    initialValue: currentConfig.provider,
    onBeforeOpen: () => closeOtherMenus(providerCombo ?? undefined),
    onChange: (provider) => {
      const authMode = provider === "anthropic" ? "api_key" : currentConfig.authMode;
      authModeCombo?.setValue(authMode);
      currentConfig = {
        ...currentConfig,
        authMode,
        provider,
      };
      syncAuthPanels();
      syncModelSelector("preferDefault");
      renderHooks(hookStatuses);
      void saveConfig();
    },
  });

  if (!hotkeyCombo || !authModeCombo || !providerCombo) {
    return;
  }
  comboControllers.push(hotkeyCombo, authModeCombo, providerCombo);

  /** Alterna a visibilidade entre os hooks por assinatura/local e o cofre de chave de API. */
  function syncAuthPanels(): void {
    const authMode = authModeCombo!.getValue();
    const provider = providerCombo!.getValue();
    const usingKey = authMode === "api_key" && provider !== "ollama";
    hooksBox!.hidden = authMode !== "subscription";
    keyBox!.hidden = !usingKey;

    if (!usingKey) {
      keyStatus!.textContent = provider === "ollama"
        ? "Ollama local não usa chave de API."
        : "Modo por assinatura selecionado.";
      return;
    }
    const found = providerStatuses.find((p) => p.provider === provider);
    keyStatus!.textContent = found?.configured
      ? "Chave configurada no Cofre do Windows."
      : "Nenhuma chave salva no Cofre do Windows para este provedor.";
  }

  /**
   * Resolve a lista de modelos liberados para o provedor e modo de acesso atuais.
   * @param provider Identificador do provedor (`gemini`, `openai`, `anthropic`, `ollama`).
   * @param authMode Modo selecionado (`subscription` ou `api_key`).
   */
  function resolveModelOptions(provider: string, authMode: string): {
    options: ModelOption[];
    detectedDefault?: string;
    hasDetected: boolean;
  } {
    if (authMode === "subscription") {
      const hook = hookStatuses.find((h) => h.id === provider);
      const rich = hook?.modelOptions && hook.modelOptions.length > 0
        ? hook.modelOptions
        : (hook?.models ?? []).map((id) => ({ id, label: id }));
      if (rich.length > 0) {
        return {
          options: rich,
          detectedDefault: hook?.defaultModel ?? rich[0].id,
          hasDetected: true,
        };
      }
      const fallback = DEFAULT_MODELS[provider];
      return {
        options: fallback ? [{ id: fallback, label: `${fallback} (padrão)` }] : [],
        detectedDefault: fallback,
        hasDetected: false,
      };
    }

    const curated = API_KEY_MODELS[provider] ?? [];
    if (curated.length > 0) {
      return { options: curated, detectedDefault: curated[0].id, hasDetected: false };
    }
    const fallback = DEFAULT_MODELS[provider];
    return {
      options: fallback ? [{ id: fallback, label: fallback }] : [],
      detectedDefault: fallback,
      hasDetected: false,
    };
  }

  /** Retorna o rótulo amigável de conta/modo para o rodapé do seletor de modelos. */
  function describeAccountFooter(): { title: string; subtitle: string } {
    const provider = currentConfig.provider;
    const authMode = currentConfig.authMode || "subscription";
    if (authMode === "api_key") {
      return { title: "Chave de API", subtitle: "Armazenada no Cofre do Windows" };
    }
    const hook = hookStatuses.find((h) => h.id === provider);
    if (provider === "gemini") {
      return {
        title: "Antigravity CLI",
        subtitle: hook?.ready ? "Conta Google autenticada" : "Autenticação pendente",
      };
    }
    if (provider === "openai") {
      return {
        title: "OpenAI Codex CLI",
        subtitle: hook?.ready ? "Assinatura ChatGPT conectada" : "Login pendente",
      };
    }
    return {
      title: "Ollama Local",
      subtitle: hook?.ready ? "Instância 100% offline" : "Serviço local inativo",
    };
  }

  /** Posiciona o popover de modelos acima ou abaixo do botão gatilho dentro da janela. */
  function positionModelPopover(): void {
    positionFloatingPopover(modelTrigger!, modelPopover!, 320);
    modelPopover!.dataset.inlineTiers = window.innerWidth < 680 ? "true" : "false";
  }

  /** Fecha o popover agrupado e limpa eventual temporizador e submenu lateral. */
  function closeModelMenu(): void {
    if (!menuOpen && !activeSubmenuEl) return;
    menuOpen = false;
    openSubmenuKey = null;
    if (submenuCloseTimer !== null) {
      window.clearTimeout(submenuCloseTimer);
      submenuCloseTimer = null;
    }
    if (activeSubmenuEl) {
      activeSubmenuEl.remove();
      activeSubmenuEl = null;
    }
    modelPopover!.hidden = true;
    modelPopover!.innerHTML = "";
    modelTrigger!.setAttribute("aria-expanded", "false");
  }

  /** Seleciona um ID de modelo definitivo, atualiza o botão gatilho, fecha o menu e persiste. */
  function selectModelId(nextId: string): void {
    const cleaned = nextId.trim();
    if (!cleaned) return;
    currentConfig = { ...currentConfig, modelId: cleaned };
    modelInput!.value = cleaned;
    modelInput!.hidden = true;
    closeModelMenu();
    syncModelTrigger();
    void saveConfig();
  }

  /** Atualiza o ícone, nome da família e variante exibidos no botão fechado do seletor. */
  function syncModelTrigger(): void {
    const activeId = currentConfig.modelId.trim();
    let matchedGroup: ModelFamilyGroup | undefined;
    let matchedVariant: ModelVariant | undefined;

    for (const group of currentGroups) {
      const hit = group.variants.find((variant) => variant.id === activeId);
      if (hit) {
        matchedGroup = group;
        matchedVariant = hit;
        break;
      }
    }

    modelTriggerIcon!.innerHTML = "";
    if (matchedGroup && matchedVariant) {
      modelTriggerIcon!.append(createModelBrandIcon(matchedGroup.brand));
      modelTriggerName!.textContent = matchedGroup.familyName;
      modelTriggerTier!.textContent = matchedVariant.label;
      modelTriggerTier!.hidden = !matchedVariant.label;
      return;
    }

    const fallbackBrand = inferModelBrand(activeId, activeId, currentConfig.provider);
    modelTriggerIcon!.append(createModelBrandIcon(fallbackBrand));
    modelTriggerName!.textContent = activeId || "Selecionar modelo";
    modelTriggerTier!.textContent = activeId ? "Manual" : "";
    modelTriggerTier!.hidden = !activeId;
  }

  /** Constrói e abre o menu flutuante agrupado por família de modelo e níveis de variante. */
  function openModelMenu(): void {
    closeOtherMenus("model");
    menuOpen = true;
    openSubmenuKey = null;
    if (activeSubmenuEl) {
      activeSubmenuEl.remove();
      activeSubmenuEl = null;
    }
    modelTrigger!.setAttribute("aria-expanded", "true");
    modelPopover!.innerHTML = "";
    modelPopover!.hidden = false;

    const header = document.createElement("div");
    header.className = "model-picker-header";
    const title = document.createElement("span");
    title.textContent = "Modelo";
    const count = document.createElement("span");
    count.textContent = currentHasDetected
      ? `${currentTotalOptions} liberado(s)`
      : `${currentTotalOptions} sugerido(s)`;
    header.append(title, count);

    const list = document.createElement("ul");
    list.className = "model-picker-list";
    list.setAttribute("role", "listbox");

    // Monta o submenu em `document.body` porque `backdrop-filter` no popover cria containing block para `position: fixed`.
    const submenu = document.createElement("div");
    submenu.className = "model-tier-submenu";
    submenu.hidden = true;
    document.body.append(submenu);
    activeSubmenuEl = submenu;

    const cancelSubmenuClose = () => {
      if (submenuCloseTimer !== null) {
        window.clearTimeout(submenuCloseTimer);
        submenuCloseTimer = null;
      }
    };

    const scheduleSubmenuClose = () => {
      cancelSubmenuClose();
      submenuCloseTimer = window.setTimeout(() => {
        openSubmenuKey = null;
        submenu.hidden = true;
        for (const btn of list.querySelectorAll<HTMLButtonElement>(".model-family-row")) {
          btn.dataset.submenuOpen = "false";
        }
      }, 180);
    };

    const showSubmenuForGroup = (group: ModelFamilyGroup, rowBtn: HTMLButtonElement) => {
      if (window.innerWidth < 680 || group.variants.length <= 1) {
        submenu.hidden = true;
        return;
      }
      cancelSubmenuClose();
      openSubmenuKey = group.key;
      for (const btn of list.querySelectorAll<HTMLButtonElement>(".model-family-row")) {
        btn.dataset.submenuOpen = btn === rowBtn ? "true" : "false";
      }

      submenu.innerHTML = "";
      // Monta as variantes da família focalizada para seleção imediata do tier.
      for (const variant of group.variants) {
        const tierBtn = document.createElement("button");
        tierBtn.type = "button";
        tierBtn.className = "model-tier-item";
        const isActive = variant.id === currentConfig.modelId;
        tierBtn.dataset.selected = String(isActive);

        const labelSpan = document.createElement("span");
        labelSpan.textContent = variant.label || variant.fullLabel;
        tierBtn.append(labelSpan);

        if (isActive) {
          const check = document.createElement("span");
          check.className = "model-family-check";
          check.textContent = "✓";
          tierBtn.append(check);
        }

        tierBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          selectModelId(variant.id);
        });
        submenu.append(tierBtn);
      }

      submenu.hidden = false;
      const popRect = modelPopover!.getBoundingClientRect();
      const rowRect = rowBtn.getBoundingClientRect();
      const subWidth = Math.max(168, submenu.offsetWidth || 168);
      const subHeight = submenu.offsetHeight || group.variants.length * 34 + 12;
      const openLeft = popRect.right + subWidth + 14 > window.innerWidth;
      const left = openLeft
        ? Math.max(12, popRect.left - subWidth - 4)
        : Math.min(window.innerWidth - subWidth - 12, popRect.right + 4);
      const top = Math.max(12, Math.min(window.innerHeight - subHeight - 12, rowRect.top - 6));

      submenu.style.left = `${Math.round(left)}px`;
      submenu.style.top = `${Math.round(top)}px`;
    };

    submenu.addEventListener("mouseenter", cancelSubmenuClose);
    submenu.addEventListener("mouseleave", scheduleSubmenuClose);

    // Monta cada família com ícone da marca, tier preferido/ativo e submenu de níveis.
    for (const group of currentGroups) {
      const li = document.createElement("li");
      li.className = "model-family-item";
      const activeVariant = group.variants.find((v) => v.id === currentConfig.modelId);
      const preferredVariant = activeVariant
        ?? group.variants.find((v) => v.label.toLowerCase() === "medium")
        ?? group.variants[0];
      const hasMulti = group.variants.length > 1;
      li.dataset.expanded = String(Boolean(activeVariant && hasMulti));

      const rowBtn = document.createElement("button");
      rowBtn.type = "button";
      rowBtn.className = "model-family-row";
      rowBtn.dataset.selected = String(Boolean(activeVariant));
      rowBtn.dataset.indent = String(group.indented);
      rowBtn.dataset.submenuOpen = "false";

      if (!group.indented) {
        const iconSpan = document.createElement("span");
        iconSpan.className = "model-picker-brand";
        iconSpan.append(createModelBrandIcon(group.brand));
        rowBtn.append(iconSpan);
      }

      const copy = document.createElement("span");
      copy.className = "model-family-copy";
      const nameEl = document.createElement("strong");
      nameEl.textContent = group.familyName;
      copy.append(nameEl);
      if (preferredVariant.label) {
        const tierEl = document.createElement("small");
        tierEl.textContent = preferredVariant.label;
        copy.append(tierEl);
      }

      const trailing = document.createElement("span");
      trailing.className = "model-family-trailing";
      if (activeVariant) {
        const check = document.createElement("span");
        check.className = "model-family-check";
        check.textContent = "✓";
        trailing.append(check);
      }
      if (hasMulti) {
        const chevron = document.createElement("span");
        chevron.textContent = "›";
        trailing.append(chevron);
      }

      rowBtn.append(copy, trailing);

      if (hasMulti) {
        rowBtn.addEventListener("mouseenter", () => showSubmenuForGroup(group, rowBtn));
        rowBtn.addEventListener("focus", () => showSubmenuForGroup(group, rowBtn));
        rowBtn.addEventListener("mouseleave", scheduleSubmenuClose);
        rowBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          if (window.innerWidth < 680) {
            li.dataset.expanded = li.dataset.expanded === "true" ? "false" : "true";
            return;
          }
          if (openSubmenuKey === group.key && !submenu.hidden) {
            selectModelId(preferredVariant.id);
          } else {
            showSubmenuForGroup(group, rowBtn);
          }
        });

        const inlineWrap = document.createElement("div");
        inlineWrap.className = "model-tier-inline";
        for (const variant of group.variants) {
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = "model-tier-chip";
          chip.dataset.selected = String(variant.id === currentConfig.modelId);
          chip.textContent = variant.label || variant.fullLabel;
          chip.addEventListener("click", (event) => {
            event.stopPropagation();
            selectModelId(variant.id);
          });
          inlineWrap.append(chip);
        }
        li.append(rowBtn, inlineWrap);
      } else {
        rowBtn.addEventListener("mouseenter", scheduleSubmenuClose);
        rowBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          selectModelId(preferredVariant.id);
        });
        li.append(rowBtn);
      }

      list.append(li);
    }

    const footerMeta = describeAccountFooter();
    const footer = document.createElement("div");
    footer.className = "model-picker-footer";
    const planCopy = document.createElement("div");
    planCopy.className = "model-picker-plan";
    const planTitle = document.createElement("strong");
    planTitle.textContent = footerMeta.title;
    const planSub = document.createElement("small");
    planSub.textContent = footerMeta.subtitle;
    planCopy.append(planTitle, planSub);

    const customBtn = document.createElement("button");
    customBtn.type = "button";
    customBtn.className = "settings-action model-picker-custom-btn";
    customBtn.textContent = "ID manual";
    customBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      closeModelMenu();
      modelInput!.hidden = false;
      modelInput!.value = currentConfig.modelId;
      modelInput!.focus();
      modelInput!.select();
    });
    footer.append(planCopy, customBtn);

    modelPopover!.append(header, list, footer);
    positionModelPopover();
  }

  /**
   * Atualiza o catálogo agrupado de modelos conforme a conta conectada e alinha o padrão quando necessário.
   * @param alignMode `alignDetected` alinha legado obsoleto aos modelos da conta; `preferDefault` troca para o padrão do provedor; `preserve` mantém o valor atual.
   */
  function syncModelSelector(alignMode: "preserve" | "alignDetected" | "preferDefault" = "preserve"): void {
    const provider = currentConfig.provider;
    const authMode = currentConfig.authMode || "subscription";
    const { options, detectedDefault, hasDetected } = resolveModelOptions(provider, authMode);

    let nextModel = currentConfig.modelId.trim();
    const isKnown = options.some((opt) => opt.id === nextModel);
    let changed = false;

    if (alignMode === "preferDefault") {
      const target = detectedDefault ?? DEFAULT_MODELS[provider] ?? nextModel;
      if (target && target !== nextModel) {
        nextModel = target;
        changed = true;
      }
    } else if (alignMode === "alignDetected" && hasDetected && !isKnown) {
      const target = detectedDefault ?? options[0]?.id;
      if (target && target !== nextModel) {
        nextModel = target;
        changed = true;
      }
    }

    if (changed) {
      currentConfig = { ...currentConfig, modelId: nextModel };
    }

    currentGroups = groupModelOptions(options, provider);
    currentHasDetected = hasDetected;
    currentTotalOptions = options.length;
    modelInput!.value = nextModel;
    if (options.some((opt) => opt.id === nextModel)) {
      modelInput!.hidden = true;
    }

    syncModelTrigger();
    if (menuOpen) {
      openModelMenu();
    }

    if (changed && alignMode === "alignDetected") {
      void saveConfig();
    }
  }

  /**
   * Renderiza os conectores de assinatura (Gemini CLI, Codex CLI) e Ollama local com botões de login/seleção.
   * @param hooks Lista atual retornada pelo Core Rust.
   */
  function renderHooks(hooks: HookStatus[]): void {
    hooksList!.innerHTML = "";
    // Percorre cada hook oficial montando um card selecionável com ícone, status e rodapé de ação.
    for (const hook of hooks) {
      const meta = HOOK_VISUALS[hook.id];
      const isCurrent = currentConfig.provider === hook.id;
      const stateKind = hook.ready ? "ready" : hook.installed ? "pending" : "absent";

      const row = document.createElement("li");
      row.className = "agent-hook-row";
      row.dataset.active = String(isCurrent);
      row.dataset.state = stateKind;

      const header = document.createElement("div");
      header.className = "agent-hook-top";

      const iconBox = document.createElement("span");
      iconBox.className = "agent-hook-icon";
      iconBox.append(createModelBrandIcon(meta?.brand ?? "gemini"));

      const badge = document.createElement("span");
      badge.className = `state-pill agent-hook-badge${hook.ready ? " state-pill-active" : ""}`;
      const dot = document.createElement("i");
      dot.className = "agent-hook-dot";
      dot.setAttribute("aria-hidden", "true");
      const badgeLabel = document.createElement("span");
      badgeLabel.textContent = hook.ready ? "Pronto" : hook.installed ? "Login pendente" : "Ausente";
      badge.append(dot, badgeLabel);
      header.append(iconBox, badge);

      const titleWrap = document.createElement("div");
      titleWrap.className = "agent-hook-titles";
      const title = document.createElement("strong");
      title.textContent = meta?.title ?? hook.label;
      const subtitle = document.createElement("span");
      subtitle.textContent = meta?.subtitle ?? hook.id;
      titleWrap.append(title, subtitle);

      const detail = document.createElement("small");
      detail.className = "agent-hook-detail";
      if (hook.id === "ollama" && hook.models.length > 0) {
        detail.textContent = `Modelos locais: ${hook.models.slice(0, 3).join(", ")}`;
      } else if (hook.ready && meta?.readyDetail) {
        detail.textContent = meta.readyDetail;
      } else {
        detail.textContent = hook.detail;
      }

      const footer = document.createElement("div");
      footer.className = "agent-hook-footer";

      const footerHint = document.createElement("span");
      footerHint.className = "agent-hook-hint";
      footerHint.textContent = isCurrent
        ? "✓ Ativo no agente"
        : hook.ready
          ? "Pronto para alternar"
          : hook.installed
            ? "Aguardando login"
            : "Não detectado";

      const actions = document.createElement("div");
      actions.className = "agent-hook-actions";

      if (!hook.installed && (hook.id === "gemini" || hook.id === "openai")) {
        const installBtn = document.createElement("button");
        installBtn.type = "button";
        installBtn.className = "settings-action";
        installBtn.textContent = "Instalar";
        installBtn.addEventListener("click", () => {
          installBtn.disabled = true;
          installBtn.textContent = "Instalando…";
          announce(`Instalando CLI oficial de ${hook.id}...`);
          void invoke<HookStatus[]>("agent_hook_install_and_login", { provider: hook.id })
            .then((updatedHooks) => {
              hookStatuses = updatedHooks;
              syncModelSelector("alignDetected");
              renderHooks(updatedHooks);
              announce("CLI instalado e autorização oficial aberta no navegador. Conclua o login e clique em Verificar.");
            })
            .catch((err) => {
              installBtn.disabled = false;
              installBtn.textContent = "Instalar";
              announce(typeof err === "string" ? err : "Não foi possível instalar o CLI oficial.");
            });
        });
        actions.append(installBtn);
      } else if (hook.installed && !hook.ready && (hook.id === "gemini" || hook.id === "openai")) {
        const loginBtn = document.createElement("button");
        loginBtn.type = "button";
        loginBtn.className = "settings-action settings-action-primary";
        loginBtn.textContent = hook.id === "gemini" ? "Login Google" : "Login ChatGPT";
        loginBtn.addEventListener("click", () => {
          void invoke("agent_hook_login", { provider: hook.id })
            .then(() => announce("Terminal de login oficial aberto. Após autenticar, clique em Verificar."))
            .catch((err) => announce(typeof err === "string" ? err : "Erro ao abrir login oficial."));
        });
        actions.append(loginBtn);
      }

      const useBtn = document.createElement("button");
      useBtn.type = "button";
      useBtn.className = isCurrent ? "settings-action settings-action-active" : "settings-action";
      useBtn.textContent = isCurrent ? "Em uso" : "Ativar";
      useBtn.disabled = isCurrent;
      useBtn.addEventListener("click", () => {
        const chosenModel = hook.defaultModel ?? hook.modelOptions?.[0]?.id ?? hook.models[0] ?? DEFAULT_MODELS[hook.id] ?? currentConfig.modelId;
        currentConfig = {
          ...currentConfig,
          authMode: "subscription",
          provider: hook.id,
          modelId: chosenModel,
        };
        authModeCombo!.setValue("subscription");
        providerCombo!.setValue(hook.id);
        syncAuthPanels();
        syncModelSelector("preferDefault");
        renderHooks(hookStatuses);
        void saveConfig();
      });
      actions.append(useBtn);

      footer.append(footerHint, actions);
      row.append(header, titleWrap, detail, footer);
      hooksList!.append(row);
    }
    }

    /**
     * Renderiza a lista transparente de fatos aprendidos na rotina com remoção individual.
     * @param facts Lista atual retornada pelo Core Rust.
     */
    function renderFacts(facts: RoutineFact[]): void {
      factsList!.innerHTML = "";
      if (facts.length === 0) {
        const empty = document.createElement("li");
        empty.className = "agent-fact-empty";
        empty.textContent = "Nenhum fato aprendido ainda. Conforme você usa Tarefas ou Chat no Notch, os padrões aparecem aqui.";
        factsList!.append(empty);
        return;
      }

      // Cria cada item da lista usando textContent para evitar injeção na UI.
      for (const fact of facts) {
        const row = document.createElement("li");
        row.className = "agent-fact-row";

        const copy = document.createElement("div");
        const summary = document.createElement("strong");
        summary.textContent = fact.summary;
        const meta = document.createElement("small");
        meta.textContent = `Categoria: ${fact.category} · Turno: ${fact.timeWindow}`;
        copy.append(summary, meta);

        const del = document.createElement("button");
        del.type = "button";
        del.className = "settings-action";
        del.textContent = "Apagar";
        del.addEventListener("click", () => {
          if (!isTauri()) return;
          void invoke<AgentMemorySnapshot["memory"]>("agent_memory_delete", { id: fact.id })
            .then((memory) => {
              renderFacts(memory.facts);
              announce("Fato removido da memória de rotina.");
            })
            .catch(() => announce("Não foi possível remover o fato."));
        });

        row.append(copy, del);
        factsList!.append(row);
      }
    }

    /** Persiste alterações de modo de acesso, provedor, modelo, atalho e toggles no Core Rust. */
    async function saveConfig(): Promise<void> {
      if (!isTauri()) return;
      try {
        currentConfig = await invoke<LearningConfig>("agent_learning_config_set", {
          config: currentConfig,
        });
        announce("Preferências do Windows-Use salvas localmente.");
      } catch (error) {
        announce(typeof error === "string" ? error : "Não foi possível salvar preferências do agente.");
      }
    }

    /** Carrega estado completo do Core Rust ao abrir a janela principal. */
    async function loadSnapshot(): Promise<void> {
      if (!isTauri()) {
        sidecarBadge!.textContent = "Prévia no navegador";
        renderHooks([]);
        renderFacts([]);
        return;
      }
      try {
        const snapshot = await invoke<AgentMemorySnapshot>("agent_memory_list");
        currentConfig = snapshot.memory.learningConfig;
        providerStatuses = snapshot.providers;
        hookStatuses = snapshot.hooks;

        sidecarBadge!.textContent = snapshot.hostStatus.sidecarFound
          ? "Windows-Use pronto"
          : "Python pendente (uv sync)";
        sidecarBadge!.title = snapshot.hostStatus.sidecarFound
          ? `Host ativo (${snapshot.hostStatus.sidecarKind})`
          : "Execute uv sync no TokibiAgentHost";
        sidecarBadge!.classList.toggle("state-pill-active", snapshot.hostStatus.sidecarFound);

        authModeCombo!.setValue(currentConfig.authMode || "subscription");
        providerCombo!.setValue(currentConfig.provider);
        hotkeyCombo!.setValue(currentConfig.hotkey);
        learningToggle!.setAttribute("aria-pressed", String(currentConfig.enabled));
        appCaptureToggle!.setAttribute("aria-pressed", String(currentConfig.captureActiveAppName));
        syncAuthPanels();
        syncModelSelector("alignDetected");
        renderHooks(hookStatuses);
        renderFacts(snapshot.memory.facts);
      } catch {
        sidecarBadge!.textContent = "Indisponível";
      }
    }

    modelTrigger.addEventListener("click", (event) => {
      event.stopPropagation();
      if (menuOpen) {
        closeModelMenu();
      } else {
        openModelMenu();
      }
    });

    document.addEventListener("pointerdown", (event) => {
      const target = event.target as Node | null;
      for (const ctrl of comboControllers) {
        if (!ctrl.contains(target)) ctrl.close();
      }
      if (!menuOpen) return;
      if (target && (modelPicker.contains(target) || modelPopover.contains(target) || activeSubmenuEl?.contains(target))) return;
      closeModelMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (menuOpen) {
        event.stopPropagation();
        closeModelMenu();
        modelTrigger.focus();
        return;
      }
      for (const ctrl of comboControllers) {
        ctrl.close();
      }
    });

    window.addEventListener("resize", () => {
      if (menuOpen) positionModelPopover();
      for (const ctrl of comboControllers) ctrl.reposition();
    });

    document.addEventListener(
      "scroll",
      (event) => {
        const target = event.target as Node | null;
        if (menuOpen && !(target && (modelPopover.contains(target) || activeSubmenuEl?.contains(target)))) {
          closeModelMenu();
        }
        for (const ctrl of comboControllers) {
          if (!ctrl.contains(target)) ctrl.close();
        }
      },
      true,
    );

    modelInput.addEventListener("change", () => {
      const nextModel = modelInput.value.trim();
      if (!nextModel) return;
      currentConfig = { ...currentConfig, modelId: nextModel };
      syncModelSelector("preserve");
      void saveConfig();
    });

    hooksRefreshBtn.addEventListener("click", () => {
      if (!isTauri()) return;
      void invoke<HookStatus[]>("agent_hooks_status")
        .then((hooks) => {
          hookStatuses = hooks;
          syncModelSelector("alignDetected");
          renderHooks(hooks);
          announce("Status dos hooks atualizado.");
        })
        .catch(() => announce("Erro ao verificar hooks locais."));
    });

    learningToggle.addEventListener("click", () => {
      const next = learningToggle.getAttribute("aria-pressed") !== "true";
      learningToggle.setAttribute("aria-pressed", String(next));
      currentConfig = { ...currentConfig, enabled: next };
      void saveConfig();
    });

    appCaptureToggle.addEventListener("click", () => {
      const next = appCaptureToggle.getAttribute("aria-pressed") !== "true";
      appCaptureToggle.setAttribute("aria-pressed", String(next));
      currentConfig = { ...currentConfig, captureActiveAppName: next };
      void saveConfig();
    });

    saveKeyBtn.addEventListener("click", () => {
      if (!isTauri()) return;
      const secret = keyInput.value.trim();
      if (!secret) return;
      const provider = providerCombo!.getValue();
      keyInput.value = "";
      void invoke<ProviderStatus>("agent_set_api_key", { provider, secret })
        .then((status) => {
          providerStatuses = [...providerStatuses.filter((p) => p.provider !== status.provider), status];
          syncAuthPanels();
          announce("Chave salva no Cofre do Windows.");
        })
        .catch((error) => announce(typeof error === "string" ? error : "Erro ao salvar chave."));
    });

    clearKeyBtn.addEventListener("click", () => {
      if (!isTauri()) return;
      const provider = providerCombo!.getValue();
      void invoke<ProviderStatus>("agent_set_api_key", { provider, secret: "" })
        .then((status) => {
          providerStatuses = [...providerStatuses.filter((p) => p.provider !== status.provider), status];
          syncAuthPanels();
          announce("Chave removida do Cofre do Windows.");
        })
        .catch(() => announce("Erro ao remover chave."));
    });

    factForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!isTauri()) return;
      const summary = factInput.value.trim();
      if (!summary) return;
      void invoke<AgentMemorySnapshot["memory"]>("agent_memory_upsert", {
        input: { id: null, summary, category: "manual", timeWindow: "any", pinned: true },
      }).then((memory) => {
        factInput.value = "";
        renderFacts(memory.facts);
        announce("Fato adicionado à memória de rotina.");
      }).catch((error) => announce(typeof error === "string" ? error : "Erro ao adicionar fato."));
    });

    clearAllBtn.addEventListener("click", () => {
      if (!isTauri()) return;
      void invoke<AgentMemorySnapshot["memory"]>("agent_memory_delete", { id: "*" })
        .then((memory) => {
          renderFacts(memory.facts);
          announce("Memória de rotina limpa.");
        })
        .catch(() => announce("Erro ao limpar memória."));
    });

    void loadSnapshot();
  }
