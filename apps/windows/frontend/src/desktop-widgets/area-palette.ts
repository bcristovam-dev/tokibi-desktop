import type { WeatherConditionKind } from "../state/weather";

/**
 * Cores dos cartões no estilo Colorido, todas em um lugar só para comparar e manter cada widget com a sua.
 *
 * O cartão é um degradê que escurece para baixo, onde ficam os textos menores, com um brilho no canto de cima.
 * O texto branco precisa continuar legível: ao trocar uma cor, mire em contraste de 4,5 para 1 fora do brilho.
 */

/**
 * Monta o fundo de um cartão.
 * @param from Cor no alto do cartão.
 * @param to Cor na base do cartão.
 * @param glow Cor do brilho no canto superior direito.
 */
function tint(from: string, to: string, glow: string): string {
  return `radial-gradient(75% 70% at 100% 0%,color-mix(in srgb,${glow} 32%,transparent),transparent),linear-gradient(165deg,${from},${to})`;
}

/** GitHub usa o fundo escuro do próprio site; só o brilho muda entre os três cartões. */
const github = (glow: string): string => tint("#222b3a", "#0c1016", glow);

/** Cor de cada widget, por id do catálogo. Data e Post-it têm papel próprio, e o Clima segue o tempo. */
const CARD_COLORS: Record<string, string> = {
  // Apps e arquivos
  shortcut: tint("#2a68bd", "#143a75", "#6fc3ff"),
  apps: tint("#4553b8", "#1f2768", "#9b8cff"),
  favs: tint("#9a5c0c", "#552d06", "#ffc24d"),
  recent: tint("#28697f", "#123646", "#63d3e6"),
  shelf: tint("#8b3f7d", "#431a45", "#ff9ad5"),
  // Relógios
  analog: tint("#333f80", "#14183a", "#7f8cff"),
  world: tint("#125c84", "#082a4a", "#43d0e8"),
  stopw: tint("#4a7212", "#223a08", "#c4ee4f"),
  timer: tint("#0f7470", "#07393e", "#4fe3cf"),
  pomo: tint("#b8431c", "#641b12", "#ffae57"),
  count: tint("#b52a5c", "#5c1236", "#ff8f9f"),
  prog: tint("#a14468", "#3a2a78", "#ffab6b"),
  // Calendário
  cal: tint("#5a45b8", "#291c69", "#b38cff"),
  next: tint("#b93a3c", "#691a2b", "#ff9a72"),
  dateev: tint("#5a45b8", "#291c69", "#b38cff"),
  dateag: tint("#5a45b8", "#291c69", "#b38cff"),
  // Tarefas
  nexttask: tint("#177a55", "#0a3f37", "#62e59b"),
  tasks: tint("#177a55", "#0a3f37", "#62e59b"),
  counter: tint("#177a55", "#0a3f37", "#62e59b"),
  // Mídia
  media: tint("#8a3a9c", "#2c2676", "#ff72ae"),
  // Sistema
  bat: tint("#23713a", "#0e391f", "#8ee86b"),
  sys: tint("#263f73", "#0e1836", "#4fa3ff"),
  net: tint("#0e6a85", "#07344c", "#3fdcf0"),
  disks: tint("#3350a8", "#251d60", "#62c8ff"),
  // Ferramentas
  picker: tint("#7d3fae", "#2b2a78", "#ff7fb8"),
  clip: tint("#43609e", "#1d2b52", "#a5c4ff"),
  emoji: tint("#a5461f", "#6b1f3c", "#ffd04d"),
  shots: tint("#2f5fa6", "#3a2466", "#5fd0ff"),
  water: tint("#1268b0", "#083866", "#5cd6ff"),
  conv: tint("#4c6b1f", "#1a4038", "#d2e35a"),
  kbd: tint("#4b4f5e", "#1f222b", "#c9cfe2"),
  // Mascote e IA
  pet: tint("#c03f6c", "#5b2470", "#ffb27d"),
  claude: tint("#ad5433", "#582417", "#ffb48a"),
  // GitHub
  prs: github("#8f6bff"),
  waiting: github("#f2a63b"),
  contrib: github("#2fc866"),
};

/** Céu de cada condição do tempo: sol, noite, chuva, neve e assim por diante. */
const SKY: Record<WeatherConditionKind, string> = {
  clear_day: tint("#1c72d8", "#0f4796", "#7fd8ff"),
  clear_night: tint("#2b3a86", "#0f1540", "#a9a2ff"),
  partly_cloudy: tint("#2a70bd", "#164681", "#a5dcff"),
  night_cloudy: tint("#38447c", "#181d40", "#9aa9e0"),
  cloudy: tint("#3870aa", "#1b4076", "#b9d8f5"),
  rain: tint("#2c5f86", "#122f4d", "#67c1e8"),
  storm: tint("#4a3f8c", "#17183a", "#c7a8ff"),
  snow: tint("#386d9a", "#1c4068", "#e8f7ff"),
  wind: tint("#1f7583", "#0e3f50", "#a5efe6"),
  fog: tint("#566b7d", "#2a3947", "#dbe6ec"),
};

/**
 * Cor de um widget no estilo Colorido.
 * @param id Id do catálogo.
 * @returns O fundo do cartão, ou `undefined` se o próprio desenho escolhe a cor.
 */
export function cardColor(id: string): string | undefined {
  return CARD_COLORS[id];
}

/**
 * Cor dos cartões de Clima, de acordo com o tempo.
 * @param kind Condição mostrada no cartão; sem previsão vale o céu limpo.
 */
export function skyColor(kind: WeatherConditionKind | undefined): string {
  return SKY[kind ?? "clear_day"];
}
