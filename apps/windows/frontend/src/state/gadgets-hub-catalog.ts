import { DEFAULT_CARD_HTML } from "./panel-html.js";

/** Alternativa selecionável para opções do tipo `"select"` ou `"multi"` no catálogo de widgets. */
export interface GadgetsCatalogOptionChoice {
  value: string;
  label: string;
}

/** Definição de uma opção configurável de widget no catálogo do Tokibi Gadgets Hub. */
export interface GadgetsCatalogOptionSpec {
  key: string;
  label: string;
  type: string;
  default: unknown;
  /** Lista de alternativas válidas para opções `"select"` ou `"multi"`. */
  choices?: readonly GadgetsCatalogOptionChoice[];
  /** Limite numérico mínimo aceito para opções `"number"`. */
  min?: number;
  /** Limite numérico máximo aceito para opções `"number"`. */
  max?: number;
  /** Incremento numérico para opções `"number"`. */
  step?: number;
  /** Dica curta exibida abaixo do campo na tela de configuração do widget. */
  hint?: string;
}

/** Item oficial do catálogo dos `132` widgets suportados pelo configurador 12×6 e ESP32-S3. */
export interface GadgetsCatalogItem {
  type: string;
  cat: string;
  name: string;
  desc: string;
  w: number;
  h: number;
  minW: number;
  minH: number;
  wave: string;
  status: string;
  source: string;
  espFit: string;
  options: readonly GadgetsCatalogOptionSpec[];
  /** Saiu das listas de adicionar. Continua no catálogo para as páginas que já o usam. */
  retired?: boolean;
}

/** Definição de um widget pré-alocado dentro de um modelo pronto de página `12×6`. */
export interface GadgetsTemplateWidgetSpec {
  type: string;
  title: string;
  sub: string;
  x: number;
  y: number;
  w: number;
  h: number;
  options: Readonly<Record<string, unknown>>;
}

/** Modelo oficial de página pré-pronta para `Nova página` e `Substituir por modelo...`. */
export interface GadgetsPageTemplateSpec {
  id: string;
  title: string;
  icon: string;
  desc: string;
  wave: string;
  widgets: readonly GadgetsTemplateWidgetSpec[];
}

/** Catálogo oficial completo com os `132` widgets mapeados para Android `12×6` e `ESP32-S3`. */
export const GADGETS_WIDGET_CATALOG: readonly GadgetsCatalogItem[] = [
  {
    "type": "clock",
    "cat": "Tempo",
    "name": "Relógio",
    "desc": "Relógio e data grandes; linha de status e clima atual opcionais.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "status",
        "label": "Linha de status (PC, bateria, cotas)",
        "type": "bool",
        "default": true
      },
      {
        "key": "providers",
        "label": "Provedores na linha de status",
        "type": "multi",
        "default": [
          "claude",
          "codex",
          "antigravity"
        ],
        "choices": [
          { "value": "claude", "label": "Claude Code" },
          { "value": "codex", "label": "Codex CLI" },
          { "value": "antigravity", "label": "Antigravity" },
          { "value": "chatgpt", "label": "ChatGPT" }
        ]
      },
      {
        "key": "weather",
        "label": "Clima atual",
        "type": "bool",
        "default": true
      },
      {
        "key": "place",
        "label": "Cidade, unidade e modelo",
        "type": "weather-link",
        "default": ""
      },
      {
        "key": "date",
        "label": "Data",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "analog",
    "cat": "Tempo",
    "name": "Relógio analógico",
    "desc": "Um mostrador de relógio clássico; opcionalmente para outro fuso horário.",
    "w": 3,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "seconds",
        "label": "Ponteiro dos segundos",
        "type": "bool",
        "default": true
      },
      {
        "key": "numbers",
        "label": "Números (12 · 3 · 6 · 9)",
        "type": "bool",
        "default": false
      },
      {
        "key": "zone",
        "label": "Cidade",
        "type": "timezone",
        "default": ""
      },
      {
        "key": "label",
        "label": "Rótulo",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "worldclock",
    "cat": "Tempo",
    "name": "Relógios mundiais",
    "desc": "Hora em vários fusos horários.",
    "w": 12,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "zones",
        "label": "Cidades",
        "type": "zones",
        "default": [
          "Tallinn=Europe/Tallinn",
          "Istambul=Europe/Istanbul",
          "Londres=Europe/London",
          "Nova York=America/New_York",
          "Tóquio=Asia/Tokyo"
        ]
      }
    ]
  },
  {
    "type": "calendar",
    "cat": "Tempo",
    "name": "Calendário",
    "desc": "Este mês com o dia de hoje destacado.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "startMonday",
        "label": "Iniciar semana na segunda-feira",
        "type": "bool",
        "default": true
      },
      {
        "key": "showTodayBadge",
        "label": "Mostrar selo com dia de hoje",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "agenda",
    "cat": "Pessoal",
    "name": "Agenda",
    "desc": "Próximos eventos dos calendários do Google, do Outlook e de outros serviços ligados por você. Com uma linha de altura, mostra só o próximo.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Calendários iCal ligados por você",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Agenda"
      },
      {
        "key": "links",
        "label": "Calendários ligados ao Painel",
        "type": "calendar-links",
        "default": "",
        "hint": "No Google Agenda: Configurações do calendário, Endereço secreto no formato iCal. No Outlook: Configurações, Calendário, Calendários compartilhados, Publicar, link ICS. O endereço fica cifrado neste PC."
      },
      {
        "key": "days",
        "label": "Dias à frente",
        "type": "number",
        "min": 1,
        "max": 60,
        "default": 7
      },
      {
        "key": "calendars",
        "label": "Calendários mostrados",
        "type": "calendar-names",
        "default": ""
      },
      {
        "key": "location",
        "label": "Mostrar o local",
        "type": "bool",
        "default": true
      },
      {
        "key": "open",
        "label": "Permitir abrir a reunião no PC",
        "type": "bool",
        "default": false,
        "hint": "Vale para links do Meet, Teams, Zoom, Webex, Whereby, Jitsi e Discord."
      }
    ]
  },
  {
    "type": "progress",
    "cat": "Tempo",
    "name": "Progresso do tempo",
    "desc": "Quanto do dia, semana, mês e ano já passou.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showYear",
        "label": "Exibir barra de progresso do ano",
        "type": "bool",
        "default": true
      },
      {
        "key": "showPercent",
        "label": "Mostrar porcentagens numéricas",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "countdown",
    "cat": "Tempo",
    "name": "Contagem regressiva",
    "desc": "Dias / horas até uma data.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "label",
        "label": "Rótulo",
        "type": "text",
        "default": "Ano Novo"
      },
      {
        "key": "target",
        "label": "Data e hora",
        "type": "datetime",
        "default": ""
      },
      {
        "key": "showHours",
        "label": "Mostrar horas restantes",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "pomodoro",
    "cat": "Tempo",
    "name": "Pomodoro",
    "desc": "Timer de foco com pausas, pausas longas ou uma sequência própria; vibra quando uma etapa termina.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "focus",
        "label": "Minutos de foco",
        "type": "number",
        "default": 25,
        "min": 1,
        "max": 180,
        "step": 5
      },
      {
        "key": "break",
        "label": "Minutos de pausa",
        "type": "number",
        "default": 5,
        "min": 1,
        "max": 60,
        "step": 1
      },
      {
        "key": "longEvery",
        "label": "Pausa longa a cada N sessões (0 = nunca)",
        "type": "number",
        "default": 0,
        "min": 0,
        "max": 12,
        "step": 1
      },
      {
        "key": "longBreak",
        "label": "Minutos de pausa longa",
        "type": "number",
        "default": 15,
        "min": 1,
        "max": 60,
        "step": 5
      },
      {
        "key": "sequence",
        "label": "Sequência personalizada",
        "type": "rows",
        "default": "",
        "hint": "Opcional. Sem etapas aqui, valem os minutos de foco e de pausa escolhidos acima. A sequência começa com um foco e tem até 32 etapas."
      },
      {
        "key": "rounds",
        "label": "Repetições da sequência (0 = contínuo)",
        "type": "number",
        "default": 0,
        "min": 0,
        "max": 99,
        "step": 1
      },
      {
        "key": "sound",
        "label": "Tocar alerta ao concluir etapa",
        "type": "bool",
        "default": false
      },
      {
        "key": "soundVolume",
        "label": "Volume do alerta (% do volume de mídia)",
        "type": "number",
        "default": 60,
        "min": 0,
        "max": 100,
        "step": 5
      }
    ]
  },
  {
    "type": "timer",
    "cat": "Tempo",
    "name": "Timer rápido",
    "desc": "Predefinições de um toque; vibra quando o tempo acaba.",
    "w": 3,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "label",
        "label": "Rótulo",
        "type": "text",
        "default": "Timer"
      },
      {
        "key": "presets",
        "label": "Tempos prontos",
        "type": "rows",
        "default": [
          "1",
          "3",
          "5",
          "10",
          "15",
          "25"
        ]
      },
      {
        "key": "color",
        "label": "Cor",
        "type": "color",
        "default": "#38bdf8"
      }
    ]
  },
  {
    "type": "stopwatch",
    "cat": "Tempo",
    "name": "Cronômetro",
    "desc": "Inicia, pausa e volta; continua rodando entre reinicializações.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "label",
        "label": "Rótulo",
        "type": "text",
        "default": "Cronômetro"
      },
      {
        "key": "showTenths",
        "label": "Exibir décimos de segundo",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "weather",
    "cat": "Clima & Céu",
    "name": "Clima",
    "desc": "Condições atuais para o local configurado.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "place",
        "label": "Cidade, unidade e modelo",
        "type": "weather-link",
        "default": ""
      },
      {
        "key": "showFeelsLike",
        "label": "Mostrar sensação térmica e umidade",
        "type": "bool",
        "default": true
      },
      {
        "key": "showHighLow",
        "label": "Mostrar máxima e mínima do dia",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "forecast",
    "cat": "Clima & Céu",
    "name": "Previsão",
    "desc": "Previsão horária ou diária.",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "place",
        "label": "Cidade, unidade e modelo",
        "type": "weather-link",
        "default": ""
      },
      {
        "key": "mode",
        "label": "Intervalo",
        "type": "select",
        "default": "hourly",
        "choices": [
          { "value": "hourly", "label": "Horária (próximas horas)" },
          { "value": "daily", "label": "Diária (próximos dias)" }
        ]
      }
    ]
  },
  {
    "type": "sun",
    "cat": "Clima & Céu",
    "name": "Sol e lua",
    "desc": "Nascer e pôr do sol, duração da luz do dia, UV máximo previsto e fase da lua.",
    "w": 4,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "place",
        "label": "Cidade, unidade e modelo",
        "type": "weather-link",
        "default": ""
      },
      {
        "key": "showDaylight",
        "label": "Mostrar duração da luz do dia",
        "type": "bool",
        "default": true
      },
      {
        "key": "showMoon",
        "label": "Incluir fase lunar resumida",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "air",
    "cat": "Clima & Céu",
    "name": "Condições do ar",
    "desc": "Sensação térmica, vento, umidade e chance de chuva para o local configurado.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "place",
        "label": "Cidade, unidade e modelo",
        "type": "weather-link",
        "default": ""
      },
      {
        "key": "showHumidity",
        "label": "Mostrar umidade",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "stat",
    "cat": "Computador",
    "name": "Bloco de métrica",
    "desc": "Um valor ao vivo com um minigráfico.",
    "w": 3,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "metric",
        "label": "Métrica",
        "type": "select",
        "default": "cpu"
      }
    ]
  },
  {
    "type": "gauge",
    "cat": "Computador",
    "name": "Medidor",
    "desc": "Medidor em anel para uma métrica.",
    "w": 2,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "metric",
        "label": "Métrica",
        "type": "select",
        "default": "cpu",
        "choices": [
          { "value": "cpu", "label": "Processador (CPU)" },
          { "value": "gpu", "label": "Placa de vídeo (GPU)" },
          { "value": "ram", "label": "Memória (RAM)" },
          { "value": "battery", "label": "Bateria" }
        ]
      }
    ]
  },
  {
    "type": "chart",
    "cat": "Computador",
    "name": "Gráfico",
    "desc": "Histórico recente de uma ou mais métricas.",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "metrics",
        "label": "Série",
        "type": "multi",
        "default": [
          "cpu"
        ]
      }
    ]
  },
  {
    "type": "meters",
    "cat": "Computador",
    "name": "Memória & discos",
    "desc": "Barras de uso da memória, da placa de vídeo e dos discos que você escolher, e há quanto tempo o PC está ligado.",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "items",
        "label": "O que mostrar",
        "type": "live-multi",
        "default": []
      }
    ]
  },
  {
    "type": "gpu",
    "cat": "Computador",
    "name": "Detalhes da GPU",
    "desc": "Placa de vídeo: carga, histórico, VRAM dedicada e memória compartilhada.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "gpu",
        "label": "Placa de vídeo",
        "type": "live-select",
        "default": ""
      }
    ]
  },
  {
    "type": "topprocs",
    "cat": "Computador",
    "name": "Principais processos",
    "desc": "Os aplicativos mais pesados e a quantidade de instâncias de cada um.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "sort",
        "label": "Ordenar por",
        "type": "select",
        "default": "cpu"
      }
    ]
  },
  {
    "type": "processes",
    "cat": "Computador",
    "name": "Processos",
    "desc": "Os programas mais pesados. Com a permissão em Conexões, fecha ou encerra um deles com segundo toque.",
    "w": 12,
    "h": 6,
    "minW": 4,
    "minH": 3,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Windows, com permissão em Conexões",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "endMode",
        "label": "Ao fechar um programa",
        "type": "select",
        "default": "close",
        "choices": [
          {
            "value": "close",
            "label": "Pedir para fechar, como o botão X"
          },
          {
            "value": "force",
            "label": "Encerrar na hora, sem salvar"
          }
        ]
      }
    ]
  },
  {
    "type": "media",
    "cat": "Computador",
    "name": "Tocando agora",
    "desc": "Faixa, capa, controles e volume da sessão de mídia do PC.",
    "w": 6,
    "h": 4,
    "minW": 4,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showSteamGame",
        "label": "Mostrar jogo da Steam quando não houver música tocando",
        "type": "bool",
        "default": true,
        "hint": "Mostra a capa e o tempo do jogo aberto na Steam enquanto nada toca."
      }
    ]
  },
  {
    "type": "lyrics",
    "cat": "Computador",
    "name": "Letras sincronizadas",
    "desc": "A letra da música que toca no computador, com a linha cantada em destaque enquanto toca. A busca vem desligada. Ao ligar, o Tokibi pede a letra ao LRCLIB (gratuito, sem conta).",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "lookup",
        "label": "Buscar letras no LRCLIB (envia título e artista da música)",
        "type": "bool",
        "default": false
      },
      {
        "key": "plain",
        "label": "Mostrar letras sem sincronia quando não houver sincronizadas",
        "type": "bool",
        "default": true
      },
      {
        "key": "offset",
        "label": "Ajuste de tempo em ms (positivo mostra as linhas antes)",
        "type": "number",
        "default": 0
      }
    ]
  },
  {
    "type": "volume",
    "cat": "Computador",
    "name": "Volume",
    "desc": "Controle deslizante de volume do PC (arraste), mudo e passos. Vertical quando alto.",
    "w": 2,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "spectrum",
    "cat": "Computador",
    "name": "Barras de áudio",
    "desc": "Barras com os picos recentes do som que o PC está tocando. Não separa graves e agudos.",
    "w": 6,
    "h": 3,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "bars",
        "label": "Barras",
        "type": "number",
        "min": 4,
        "max": 48,
        "default": 24
      },
      {
        "key": "style",
        "label": "Cores",
        "type": "select",
        "default": "classic"
      },
      {
        "key": "segments",
        "label": "Barras segmentadas (estilo LED)",
        "type": "bool",
        "default": true
      },
      {
        "key": "peaks",
        "label": "Topo de pico",
        "type": "bool",
        "default": true
      },
      {
        "key": "title",
        "label": "Título (vazio = nenhum)",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "shortcuts",
    "cat": "Computador",
    "name": "Grade de atalhos",
    "desc": "Teclas que executam os atalhos cadastrados. Segurar aciona o segundo atalho, quando houver.",
    "w": 12,
    "h": 6,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "columns",
        "label": "Colunas",
        "type": "number",
        "min": 1,
        "max": 8,
        "default": 4
      },
      {
        "key": "ids",
        "label": "Atalhos (nenhum selecionado = todos)",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "button",
    "cat": "Computador",
    "name": "Botão grande",
    "desc": "Um atalho como uma tecla grande.",
    "w": 3,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "id",
        "label": "Atalho",
        "type": "shortcut",
        "default": ""
      },
      {
        "key": "showLabel",
        "label": "Mostrar o rótulo",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "trackpad",
    "cat": "Computador",
    "name": "Trackpad",
    "desc": "Controla o mouse do PC pelo celular. Um toque clica, dois dedos fazem o clique direito ou rolam a página, e segurar arrasta.",
    "w": 6,
    "h": 6,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Mouse do Windows, pelo celular",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "control",
        "label": "Permitir controlar o mouse pelo telefone",
        "type": "bool",
        "default": false,
        "hint": "Também precisa da permissão de mouse e ditado, em Conexões."
      },
      {
        "key": "sensitivity",
        "label": "Sensibilidade do ponteiro",
        "type": "number",
        "default": 1,
        "min": 0.2,
        "max": 5,
        "step": 0.1
      },
      {
        "key": "acceleration",
        "label": "Aceleração do ponteiro",
        "type": "bool",
        "default": true
      },
      {
        "key": "holdDuration",
        "label": "Duração do toque prolongado para arrastar (ms)",
        "type": "number",
        "default": 350,
        "min": 150,
        "max": 1500,
        "step": 50
      },
      {
        "key": "scrollSpeed",
        "label": "Velocidade de rolagem",
        "type": "number",
        "default": 1,
        "min": 0.2,
        "max": 5,
        "step": 0.1
      },
      {
        "key": "naturalScroll",
        "label": "Rolagem natural",
        "type": "bool",
        "default": false
      },
      {
        "key": "scrollBar",
        "label": "Barra de rolagem na borda",
        "type": "select",
        "default": "right"
      },
      {
        "key": "scrollBarWidth",
        "label": "Largura da barra de rolagem (px)",
        "type": "number",
        "default": 36,
        "min": 20,
        "max": 90,
        "step": 2
      },
      {
        "key": "haptics",
        "label": "Feedback tátil",
        "type": "select",
        "default": "normal"
      },
      {
        "key": "scrollHaptics",
        "label": "Vibração leve ao rolar",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "docker",
    "cat": "Computador",
    "name": "Docker",
    "desc": "Mostra os containers do Docker ou do Podman deste PC, com situação, CPU e memória. Pode iniciar, parar e reiniciar cada um.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Docker ou Podman deste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Docker"
      },
      {
        "key": "filter",
        "label": "Apenas containers cujo nome ou projeto Compose contém",
        "type": "text",
        "default": ""
      },
      {
        "key": "stopped",
        "label": "Mostrar containers parados",
        "type": "bool",
        "default": true
      },
      {
        "key": "control",
        "label": "Permitir iniciar, parar e reiniciar",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "discord",
    "cat": "Computador",
    "name": "Discord",
    "desc": "Mostra o canal de voz, quem está nele, os canais para entrar e as notificações recentes, com botões de silenciar, ensurdecer e sair. Usa o aplicativo do Discord aberto no PC.",
    "w": 4,
    "h": 5,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Aplicativo do Discord neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Seu aplicativo do Discord",
        "type": "discord-link",
        "default": "",
        "hint": "Em discord.com/developers/applications, crie um aplicativo. Em OAuth2, adicione o redirecionamento http://localhost e copie o Client ID e o Client Secret. O Discord só libera esse acesso ao dono do aplicativo e às pessoas convidadas como testadoras."
      },
      {
        "key": "channels",
        "label": "Mostrar os canais de voz para entrar",
        "type": "bool",
        "default": true
      },
      {
        "key": "notifications",
        "label": "Mostrar notificações recentes",
        "type": "bool",
        "default": true
      },
      {
        "key": "control",
        "label": "Permitir silenciar, ensurdecer, sair e entrar pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "steam",
    "cat": "Computador",
    "name": "Amigos da Steam",
    "desc": "Amigos da Steam online, com retrato, situação e jogo atual.",
    "w": 6,
    "h": 5,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Steam, com a sua chave da Web API",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com a Steam",
        "type": "steam-link",
        "default": ""
      },
      {
        "key": "offline",
        "label": "Mostrar amigos offline",
        "type": "bool",
        "default": false
      },
      {
        "key": "sort",
        "label": "Ordenar por",
        "type": "select",
        "default": "ingame",
        "choices": [
          {
            "value": "ingame",
            "label": "Em jogo primeiro"
          },
          {
            "value": "status",
            "label": "Online primeiro"
          },
          {
            "value": "name",
            "label": "Ordem alfabética"
          }
        ]
      },
      {
        "key": "showStatusChip",
        "label": "Mostrar os totais no topo",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "steam-activity",
    "cat": "Computador",
    "name": "Atividade de amigos da Steam",
    "desc": "Mostra quando os amigos entram, saem, abrem ou fecham um jogo, desde que o Tokibi abriu.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Steam, com a sua chave da Web API",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com a Steam",
        "type": "steam-link",
        "default": ""
      },
      {
        "key": "events",
        "label": "Eventos mostrados",
        "type": "select",
        "default": "all",
        "choices": [
          {
            "value": "all",
            "label": "Todos"
          },
          {
            "value": "games",
            "label": "Só jogos"
          },
          {
            "value": "presence",
            "label": "Só online e offline"
          }
        ]
      },
      {
        "key": "showTimestamps",
        "label": "Mostrar há quanto tempo",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "steam-playing",
    "cat": "Computador",
    "name": "Jogando agora · Steam",
    "desc": "Jogo aberto na Steam, com capa, tempo de sessão, horas totais e uso de GPU e CPU.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Nativo Windows (Steam local)",
    "source": "Módulo Windows (Registro Steam + manifestos `.acf`/`.vdf` + GPU/CPU)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showCover",
        "label": "Exibir capa oficial do jogo",
        "type": "bool",
        "default": true
      },
      {
        "key": "showSessionTimer",
        "label": "Mostrar cronômetro da sessão atual",
        "type": "bool",
        "default": true
      },
      {
        "key": "showPlaytime",
        "label": "Mostrar horas totais jogadas",
        "type": "bool",
        "default": true
      },
      {
        "key": "showHardwareStats",
        "label": "Exibir carga de GPU, VRAM e CPU durante o jogo",
        "type": "bool",
        "default": true
      },
      {
        "key": "idleBehavior",
        "label": "Quando nenhum jogo estiver em execução",
        "type": "select",
        "default": "recent",
        "choices": [
          { "value": "recent", "label": "Mostrar último jogo jogado" },
          { "value": "launcher", "label": "Mostrar os 3 últimos jogos" },
          { "value": "waiting", "label": "Aguardar próxima partida" }
        ]
      },
      {
        "key": "allowLaunch",
        "label": "Permitir abrir jogo selecionado com 1 clique pelo card",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "steam-library",
    "cat": "Computador",
    "name": "Biblioteca da Steam",
    "desc": "Até 12 jogos instalados, com capa, horas e espaço em disco. Os favoritos aparecem primeiro.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showCover",
        "label": "Mostrar capas",
        "type": "bool",
        "default": true
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "favorites",
        "label": "Jogos favoritos",
        "type": "rows",
        "default": [],
        "hint": "Eles aparecem primeiro, nesta ordem."
      },
      {
        "key": "onlyFavorites",
        "label": "Mostrar só os jogos favoritos",
        "type": "bool",
        "default": false
      },
      {
        "key": "limit",
        "label": "Jogos mostrados",
        "type": "number",
        "min": 1,
        "max": 12,
        "default": 8
      },
      {
        "key": "allowLaunch",
        "label": "Permitir abrir jogos",
        "type": "bool",
        "default": false
      },
      {
        "key": "confirm",
        "label": "Pedir um segundo toque para abrir",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "apps",
    "cat": "Computador",
    "name": "Todos os aplicativos",
    "desc": "Lista os aplicativos do menu Iniciar, com busca, e abre no PC o que você tocar.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Menu Iniciar do Windows",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Apps"
      },
      {
        "key": "control",
        "label": "Permitir abrir aplicativos por este cartão",
        "type": "bool",
        "default": false
      },
      {
        "key": "search",
        "label": "Mostrar a caixa de busca",
        "type": "bool",
        "default": true
      },
      {
        "key": "confirm",
        "label": "Perguntar antes de abrir (toque duas vezes no aplicativo)",
        "type": "bool",
        "default": true
      },
      {
        "key": "pinned",
        "label": "Aplicativos mostrados primeiro",
        "type": "rows",
        "default": "",
        "hint": "Escolha na lista de programas deste PC. Na placa, aparecem só os escolhidos aqui."
      }
    ]
  },
  {
    "type": "obs",
    "cat": "Computador",
    "name": "OBS Studio",
    "desc": "A cena atual, os tempos de gravação e transmissão e os botões principais do OBS.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "scenes",
        "label": "Mostrar os botões de cena",
        "type": "bool",
        "default": true
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false,
        "hint": "Entrar e sair do ar pede um segundo toque."
      }
    ]
  },
  {
    "type": "app-console",
    "cat": "Computador",
    "name": "Console de aplicativo",
    "desc": "Teclas que acompanham o aplicativo em primeiro plano no PC, com conjuntos para navegadores e editores de código.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "control",
        "label": "Enviar teclas para o computador",
        "type": "bool",
        "default": true
      },
      {
        "key": "dial",
        "label": "Mostrar as teclas de zoom",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "dictate",
    "cat": "Computador",
    "name": "Ditado",
    "desc": "Toque e fale: o texto é digitado na janela em uso no PC. No Android, a voz é reconhecida pelo serviço do aparelho. No iPhone, pelo ditado do teclado.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Voz do celular ou ditado do Windows",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "control",
        "label": "Digitar o texto no computador",
        "type": "bool",
        "default": false,
        "hint": "Também precisa da permissão de mouse e ditado, em Conexões."
      },
      {
        "key": "mic",
        "label": "Microfone",
        "type": "select",
        "default": "phone"
      },
      {
        "key": "enter",
        "label": "Pressionar Enter após o texto",
        "type": "bool",
        "default": false
      },
      {
        "key": "language",
        "label": "Idioma",
        "type": "select",
        "default": "",
        "choices": [
          { "value": "", "label": "O do telefone" },
          { "value": "pt-BR", "label": "Português (Brasil)" },
          { "value": "pt-PT", "label": "Português (Portugal)" },
          { "value": "en-US", "label": "Inglês (Estados Unidos)" },
          { "value": "en-GB", "label": "Inglês (Reino Unido)" },
          { "value": "es-ES", "label": "Espanhol (Espanha)" },
          { "value": "es-MX", "label": "Espanhol (México)" },
          { "value": "fr-FR", "label": "Francês" },
          { "value": "de-DE", "label": "Alemão" },
          { "value": "it-IT", "label": "Italiano" },
          { "value": "ja-JP", "label": "Japonês" },
          { "value": "ko-KR", "label": "Coreano" },
          { "value": "zh-CN", "label": "Chinês (simplificado)" }
        ]
      },
      {
        "key": "offline",
        "label": "Reconhecer apenas no telefone (Android 12+, com o idioma offline dele)",
        "type": "bool",
        "default": false,
        "hint": "Desligado, o serviço de voz do Android pode enviar o áudio à internet."
      }
    ]
  },
  {
    "type": "command",
    "cat": "Computador",
    "name": "Comando",
    "desc": "Roda um script autorizado de tempos em tempos e mostra o que ele escreve. Toque para rodar na hora.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Script autorizado neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Script deste cartão",
        "type": "pc-items",
        "default": [],
        "hint": "Só arquivos .ps1, .bat e .cmd escolhidos na janela do Windows podem rodar. Se o arquivo mudar, ele para até você autorizar de novo."
      },
      {
        "key": "control",
        "label": "Permitir executar por este cartão",
        "type": "bool",
        "default": false
      },
      {
        "key": "interval",
        "label": "A cada (segundos)",
        "type": "number",
        "default": 30,
        "min": 5,
        "max": 86400
      }
    ]
  },
  {
    "type": "html",
    "cat": "Web & Dados",
    "name": "HTML personalizado",
    "desc": "Seu próprio HTML, CSS e JavaScript, em um quadro isolado e sem rede, com dados do PC, da mídia e do clima.",
    "w": 3,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Código escrito no cartão",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "html",
        "label": "HTML, com <style> e <script>",
        "type": "textarea",
        "default": DEFAULT_CARD_HTML,
        "hint": "Até 8.000 caracteres. Use tokibi.on('state', fn), 'media' ou 'weather' para receber os dados."
      },
      {
        "key": "transparent",
        "label": "Sem fundo do cartão",
        "type": "bool",
        "default": false
      },
      {
        "key": "control",
        "label": "Permitir que o código acione atalhos e troque de página",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "quotas",
    "cat": "IA & Código",
    "name": "Cotas de IA",
    "desc": "Limites de uso dos serviços de IA, com marcador do ritmo de consumo.",
    "w": 12,
    "h": 6,
    "minW": 4,
    "minH": 3,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "providers",
        "label": "Provedores do cartão",
        "type": "multi",
        "default": [
          "claude",
          "codex",
          "antigravity"
        ],
        "choices": [
          { "value": "claude", "label": "Claude Code" },
          { "value": "codex", "label": "Codex CLI" },
          { "value": "antigravity", "label": "Antigravity" },
          { "value": "chatgpt", "label": "ChatGPT" }
        ]
      },
      {
        "key": "rotate",
        "label": "Alternar provedores automaticamente",
        "type": "bool",
        "default": true
      },
      {
        "key": "pageSize",
        "label": "Cartões por vez (0 = todos)",
        "type": "number",
        "min": 0,
        "max": 4,
        "default": 2
      },
      {
        "key": "rotateInterval",
        "label": "Alternar a cada (segundos)",
        "type": "number",
        "min": 2,
        "max": 120,
        "default": 8
      }
    ]
  },
  {
    "type": "codexbar",
    "cat": "IA & Código",
    "name": "CodexBar",
    "desc": "Cotas de IA ao vivo com rodízio, número de cartões e intervalos personalizados.",
    "w": 12,
    "h": 6,
    "minW": 4,
    "minH": 3,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "providers",
        "label": "Provedores do cartão",
        "type": "multi",
        "default": [
          "claude",
          "codex",
          "antigravity"
        ],
        "choices": [
          { "value": "claude", "label": "Claude Code" },
          { "value": "codex", "label": "Codex CLI" },
          { "value": "antigravity", "label": "Antigravity" },
          { "value": "chatgpt", "label": "ChatGPT" }
        ]
      },
      {
        "key": "showOverview",
        "label": "Incluir cartão de visão geral",
        "type": "bool",
        "default": false
      },
      {
        "key": "rotate",
        "label": "Alternar provedores automaticamente",
        "type": "bool",
        "default": true
      },
      {
        "key": "pageSize",
        "label": "Cartões por vez (0 = todos)",
        "type": "number",
        "min": 0,
        "max": 4,
        "default": 2
      },
      {
        "key": "rotateInterval",
        "label": "Alternar a cada (segundos)",
        "type": "number",
        "min": 2,
        "max": 120,
        "default": 8
      }
    ]
  },
  {
    "type": "quotaring",
    "cat": "IA & Código",
    "name": "Anel de cota",
    "desc": "Um limite de uso de IA como um anel compacto com marcador de ritmo.",
    "w": 3,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "provider",
        "label": "Provedor",
        "type": "select",
        "default": "claude"
      },
      {
        "key": "limit",
        "label": "Limite",
        "type": "select",
        "default": "0"
      }
    ]
  },
  {
    "type": "sessions",
    "cat": "IA & Código",
    "name": "Sessões de IA",
    "desc": "Sessões do Claude Code / Codex / Cursor / OpenCode / Antigravity: trabalhando, esperando, ociosa.",
    "w": 7,
    "h": 6,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "providers",
        "label": "Programas",
        "type": "live-multi",
        "default": [],
        "choices": [
          { "value": "claude", "label": "Claude Code" },
          { "value": "codex", "label": "Codex" },
          { "value": "antigravity", "label": "Antigravity" }
        ]
      },
      {
        "key": "hideIdle",
        "label": "Esconder sessões ociosas",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "github",
    "cat": "IA & Código",
    "name": "GitHub",
    "desc": "Solicitações de revisão, seus pull requests com CI, notificações.",
    "w": 5,
    "h": 6,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "show",
        "label": "O que mostrar",
        "type": "select",
        "default": "",
        "choices": [
          { "value": "", "label": "Revisões e meus pull requests" },
          { "value": "review", "label": "Só pedidos de revisão" },
          { "value": "mine", "label": "Só os meus pull requests" }
        ]
      },
      {
        "key": "repos",
        "label": "Repositórios",
        "type": "live-multi",
        "default": [],
        "hint": "Entram na lista os repositórios que têm pull request aberto."
      }
    ]
  },
  {
    "type": "note",
    "cat": "Pessoal",
    "name": "Nota",
    "desc": "Uma nota adesiva.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "text",
        "label": "Texto",
        "type": "textarea",
        "default": ""
      },
      {
        "key": "color",
        "label": "Cor",
        "type": "color",
        "default": "#fbbf24"
      }
    ]
  },
  {
    "type": "checklist",
    "cat": "Pessoal",
    "name": "Lista de tarefas",
    "desc": "Marque tarefas de uma lista própria ou de Rotinas. A lista própria pode recomeçar todo dia.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "source",
        "label": "Origem",
        "type": "select",
        "default": "custom",
        "choices": [
          { "value": "custom", "label": "Lista própria" },
          { "value": "routines", "label": "Rotinas" }
        ]
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "items",
        "label": "Itens da lista própria (um por linha)",
        "type": "lines",
        "default": []
      },
      {
        "key": "daily",
        "label": "Desmarcar lista própria todo dia",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "counter",
    "cat": "Pessoal",
    "name": "Contador",
    "desc": "Some ou subtraia pelo passo escolhido. Salva o valor e pode voltar a zero todo dia.",
    "w": 2,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "label",
        "label": "Rótulo",
        "type": "text",
        "default": "Contador"
      },
      {
        "key": "step",
        "label": "Passo",
        "type": "number",
        "default": 1,
        "min": 1,
        "max": 100
      },
      {
        "key": "daily",
        "label": "Começar do zero todo dia",
        "type": "bool",
        "default": true
      },
      {
        "key": "color",
        "label": "Cor",
        "type": "color",
        "default": "#a78bfa"
      }
    ]
  },
  {
    "type": "breathe",
    "cat": "Pessoal",
    "name": "Respirar",
    "desc": "Respiração guiada; toque para iniciar ou parar.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "pattern",
        "label": "Padrão",
        "type": "select",
        "default": "box",
        "choices": [
          { "value": "box", "label": "Quadrada (4–4–4–4)" },
          { "value": "slow", "label": "Expiração mais longa (4–6)" }
        ]
      }
    ]
  },
  {
    "type": "quote",
    "cat": "Pessoal",
    "name": "Frase",
    "desc": "Uma frase rotativa; toque para ver a próxima.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "minutes",
        "label": "Trocar a cada (minutos)",
        "type": "number",
        "default": 30,
        "min": 1,
        "max": 1440
      },
      {
        "key": "quotes",
        "label": "Suas próprias frases",
        "type": "rows",
        "default": [],
        "hint": "Sem frases suas, o cartão mostra as prontas."
      }
    ]
  },
  {
    "type": "label",
    "cat": "Pessoal",
    "name": "Título",
    "desc": "Um título de texto.",
    "w": 6,
    "h": 1,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "text",
        "label": "Texto",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "battery",
    "cat": "Pessoal",
    "name": "Bateria de um aparelho",
    "desc": "Carga do celular, deste PC ou de um aparelho sem fio, como o mouse e o fone.",
    "w": 2,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "device",
        "label": "Aparelho",
        "type": "live-select",
        "default": "",
        "hint": "Entram na lista os aparelhos que informam a carga ao Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "pcswitch",
    "cat": "Pessoal",
    "name": "Computadores",
    "desc": "Troca o PC que o celular comanda, entre os que ele já usou. Funciona no aplicativo Android.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Computadores guardados no celular",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "batteries",
    "cat": "Computador",
    "name": "Baterias de dispositivos",
    "desc": "Carga dos fones, mouses e outros aparelhos Bluetooth do PC, da bateria do PC e do celular.",
    "w": 4,
    "h": 3,
    "minW": 3,
    "minH": 1,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "phone",
        "label": "Incluir o telefone do painel",
        "type": "bool",
        "default": true
      },
      {
        "key": "low",
        "label": "Baixo abaixo de (%)",
        "type": "number",
        "min": 1,
        "max": 100,
        "default": 20
      }
    ]
  },
  {
    "type": "ha",
    "cat": "Web & Dados",
    "name": "Home Assistant",
    "desc": "Mostra luzes, interruptores, sensores, fechaduras e cenas do Home Assistant. Pode ligar, desligar e ajustar cada item.",
    "w": 6,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Home Assistant na rede local",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com o Home Assistant",
        "type": "ha-link",
        "default": ""
      },
      {
        "key": "items",
        "label": "Entidades",
        "type": "ha-items",
        "default": []
      },
      {
        "key": "control",
        "label": "Permitir comandar pelas telas",
        "type": "bool",
        "default": false,
        "hint": "Fechaduras e portões pedem um segundo toque e não aparecem como teclas na placa."
      }
    ]
  },
  {
    "type": "push",
    "cat": "Web & Dados",
    "name": "Valor enviado",
    "desc": "Mostra um valor enviado por outro programa ou script deste PC.",
    "w": 3,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "key",
        "label": "Chave",
        "type": "text",
        "default": "",
        "hint": "O nome usado no envio. Vazia, mostra o envio mais recente."
      },
      {
        "key": "title",
        "label": "Título (vazio = a partir dos dados)",
        "type": "text",
        "default": ""
      },
      {
        "key": "style",
        "label": "Estilo",
        "type": "select",
        "default": "auto"
      },
      {
        "key": "unit",
        "label": "Unidade",
        "type": "text",
        "default": ""
      },
      {
        "key": "min",
        "label": "Mínimo do medidor",
        "type": "number",
        "default": 0
      },
      {
        "key": "max",
        "label": "Máximo do medidor",
        "type": "number",
        "default": 100
      }
    ]
  },
  {
    "type": "inbox",
    "cat": "Web & Dados",
    "name": "Notificações",
    "desc": "Os avisos das suas regras e de outros programas, com a hora e o nível.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "level",
        "label": "Quais avisos",
        "type": "select",
        "default": "",
        "choices": [
          { "value": "", "label": "Todos" },
          { "value": "warn", "label": "Só atenção e erro" },
          { "value": "error", "label": "Só erro" }
        ]
      },
      {
        "key": "match",
        "label": "Só os que têm este texto",
        "type": "text",
        "default": "",
        "hint": "Deixe em branco para mostrar todos."
      }
    ]
  },
  {
    "type": "feeds",
    "cat": "Web & Dados",
    "name": "Feeds de notícias",
    "desc": "As manchetes dos sites que você escolher, por RSS.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Endereços informados no cartão",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "feeds",
        "label": "Sites",
        "type": "rows",
        "default": [],
        "hint": "Escreva o endereço do site e clique em Procurar. O Tokibi acha as notícias dele."
      },
      {
        "key": "showSource",
        "label": "Mostrar o nome do feed",
        "type": "bool",
        "default": true
      },
      {
        "key": "showTime",
        "label": "Mostrar há quanto tempo cada manchete foi publicada",
        "type": "bool",
        "default": true
      },
      {
        "key": "lines",
        "label": "Linhas por manchete",
        "type": "select",
        "default": "1"
      },
      {
        "key": "open",
        "label": "Abrir artigos no navegador do PC ao tocar",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "hackernews",
    "cat": "Web & Dados",
    "name": "Hacker News",
    "desc": "As notícias da primeira página do Hacker News, atualizadas a cada 15 minutos.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Hacker News, pela API da Algolia",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "order",
        "label": "Ordem das notícias",
        "type": "select",
        "default": "top",
        "choices": [
          { "value": "top", "label": "Mais votadas primeiro" },
          { "value": "new", "label": "Mais novas primeiro" }
        ]
      },
      {
        "key": "showTime",
        "label": "Mostrar há quanto tempo cada manchete foi publicada",
        "type": "bool",
        "default": true
      },
      {
        "key": "open",
        "label": "Abrir artigos no navegador do PC ao tocar",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "exchange",
    "cat": "Web & Dados",
    "name": "Taxas de câmbio",
    "desc": "Quanto custa cada moeda na sua, com a variação do dia e a tendência de 30 dias. Referência do Banco Central Europeu.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Banco Central Europeu, pela API Frankfurter",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "base",
        "label": "Ver preços em",
        "type": "select",
        "default": "BRL"
      },
      {
        "key": "symbols",
        "label": "Moedas",
        "type": "multi",
        "default": [
          "USD",
          "EUR",
          "GBP"
        ]
      }
    ]
  },
  {
    "type": "crypto",
    "cat": "Web & Dados",
    "name": "Preços de cripto",
    "desc": "Preços com a variação de 24 horas e a tendência de 7 dias.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "CoinGecko",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "coins",
        "label": "Moedas",
        "type": "multi",
        "default": [
          "bitcoin",
          "ethereum",
          "solana"
        ]
      },
      {
        "key": "currency",
        "label": "Moeda",
        "type": "select",
        "default": "brl"
      }
    ]
  },
  {
    "type": "photos",
    "cat": "Pessoal",
    "name": "Porta-retrato",
    "desc": "Fotos de uma pasta do PC e de suas subpastas, trocadas sozinhas. Só a pasta que você escolher é lida.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Pasta escolhida no PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "folder",
        "label": "Pasta de fotos",
        "type": "folder",
        "default": "",
        "hint": "O celular e a placa recebem as fotos reduzidas, sem o caminho da pasta e sem dados de localização."
      },
      {
        "key": "interval",
        "label": "Próxima foto a cada (segundos)",
        "type": "number",
        "default": 30,
        "min": 5,
        "max": 3600
      },
      {
        "key": "fit",
        "label": "Ajustar",
        "type": "select",
        "default": "cover",
        "choices": [
          {
            "value": "cover",
            "label": "Preencher o cartão"
          },
          {
            "value": "contain",
            "label": "Mostrar a imagem inteira"
          }
        ]
      },
      {
        "key": "shuffle",
        "label": "Aleatório",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "image",
    "cat": "Web & Dados",
    "name": "Imagem",
    "desc": "Uma imagem da internet, por endereço https, recarregada no intervalo escolhido.",
    "w": 4,
    "h": 3,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Endereço informado no cartão",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "url",
        "label": "Endereço da imagem (https://…)",
        "type": "text",
        "default": "",
        "hint": "Precisa ser público e apontar direto para a imagem, até 8 MB. Câmeras da rede local não entram aqui."
      },
      {
        "key": "minutes",
        "label": "Recarregar a cada (minutos, 0 = nunca)",
        "type": "number",
        "default": 0,
        "min": 0,
        "max": 1440
      },
      {
        "key": "fit",
        "label": "Ajustar",
        "type": "select",
        "default": "cover",
        "choices": [
          {
            "value": "cover",
            "label": "Preencher o cartão"
          },
          {
            "value": "contain",
            "label": "Mostrar a imagem inteira"
          }
        ]
      },
      {
        "key": "caption",
        "label": "Legenda",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "camera",
    "cat": "Web & Dados",
    "name": "Câmera",
    "desc": "Mostra a imagem de uma câmera da rede local, renovada no intervalo escolhido.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Câmera da rede local",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "camera",
        "label": "Câmera",
        "type": "camera",
        "default": ""
      },
      {
        "key": "seconds",
        "label": "Segundos entre as imagens",
        "type": "number",
        "default": 5,
        "min": 2,
        "max": 300,
        "step": 1
      },
      {
        "key": "fit",
        "label": "Ajuste",
        "type": "select",
        "default": "cover"
      },
      {
        "key": "caption",
        "label": "Legenda (vazio = nenhuma)",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "onair",
    "cat": "Computador",
    "name": "No ar",
    "desc": "Acende enquanto o microfone ou a câmera está em uso, ou enquanto um valor enviado está ativo.",
    "w": 3,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador Windows",
    "source": "Uso do microfone e da câmera informado pelo Windows",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "source",
        "label": "Acender por",
        "type": "select",
        "choices": [
          {
            "value": "both",
            "label": "Microfone ou câmera"
          },
          {
            "value": "mic",
            "label": "Só microfone"
          },
          {
            "value": "camera",
            "label": "Só câmera"
          },
          {
            "value": "push",
            "label": "Só o valor enviado"
          }
        ],
        "default": "both"
      },
      {
        "key": "key",
        "label": "…ou enquanto este valor enviado estiver ativo (vazio = nenhum)",
        "type": "text",
        "default": "onair"
      },
      {
        "key": "text",
        "label": "Texto",
        "type": "text",
        "default": "ON AIR"
      }
    ]
  },
  {
    "type": "wordclock",
    "cat": "Tempo",
    "name": "Relógio por extenso",
    "desc": "A hora por extenso, exata ou arredondada aos cinco minutos mais próximos: \"dez e quinze\".",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "roundFive",
        "label": "Arredondar para múltiplos de 5 minutos",
        "type": "bool",
        "default": true
      },
      {
        "key": "showPeriod",
        "label": "Mostrar período do dia (Manhã / Tarde / Noite)",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "nextup",
    "cat": "Tempo",
    "name": "A seguir",
    "desc": "Seu próximo evento do calendário, grande, com contagem regressiva; durante um evento, quanto falta para terminar.",
    "w": 4,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Calendários iCal ligados por você",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "A seguir"
      },
      {
        "key": "links",
        "label": "Calendários ligados ao Painel",
        "type": "calendar-links",
        "default": "",
        "hint": "No Google Agenda: Configurações do calendário, Endereço secreto no formato iCal. No Outlook: Configurações, Calendário, Calendários compartilhados, Publicar, link ICS. O endereço fica cifrado neste PC."
      },
      {
        "key": "calendars",
        "label": "Calendários mostrados",
        "type": "calendar-names",
        "default": ""
      },
      {
        "key": "open",
        "label": "Permitir abrir a reunião no PC",
        "type": "bool",
        "default": false,
        "hint": "Vale para links do Meet, Teams, Zoom, Webex, Whereby, Jitsi e Discord."
      }
    ]
  },
  {
    "type": "moon",
    "cat": "Clima & Céu",
    "name": "Lua",
    "desc": "A lua de hoje à noite desenhada na sua fase, quanto está iluminado e a próxima lua cheia ou nova.",
    "w": 4,
    "h": 2,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showAge",
        "label": "Exibir idade lunar em dias",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "rules",
    "cat": "Computador",
    "name": "Regras",
    "desc": "Estado de cada regra cadastrada e botão para pausar as automações por 1 hora.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "chargecare",
    "cat": "Computador",
    "name": "Cuidado com a bateria",
    "desc": "Bateria do celular, ou do PC quando não houver leitura, com aviso ao sair da faixa escolhida.",
    "w": 3,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "low",
        "label": "Carregar abaixo de (%)",
        "type": "number",
        "min": 0,
        "max": 100,
        "default": 20
      },
      {
        "key": "high",
        "label": "Tirar do carregador acima de (%)",
        "type": "number",
        "min": 0,
        "max": 100,
        "default": 80
      }
    ]
  },
  {
    "type": "stack",
    "cat": "Layout",
    "name": "Smart Stack",
    "desc": "Alterna entre vários widgets em um único espaço, como o Smart Stack do iOS.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "widgets",
        "label": "Widgets na pilha",
        "type": "stack-widgets",
        "default": [
          {
            "type": "clock",
            "enabled": true
          },
          {
            "type": "weather",
            "enabled": true
          },
          {
            "type": "media",
            "enabled": true
          }
        ]
      },
      {
        "key": "interval",
        "label": "Intervalo de rotação em segundos (0 = usar os botões)",
        "type": "number",
        "default": 10,
        "min": 0,
        "max": 300,
        "step": 1
      },
      {
        "key": "showDots",
        "label": "Pontos indicadores",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "pagebuttons",
    "cat": "Layout",
    "name": "Botões de página",
    "desc": "Botões para alternar rapidamente entre suas páginas configuradas; a página ativa fica destacada.",
    "w": 6,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Páginas exibidas (nenhuma marcada = todas)",
        "type": "pages",
        "default": []
      }
    ]
  },
  {
    "type": "audio-mixer",
    "cat": "Control Deck",
    "name": "Mixer de aplicativos",
    "desc": "Controles individuais de volume e mudo para aplicativos em execução.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "application",
        "label": "Aplicativo",
        "type": "control-target",
        "default": ""
      },
      {
        "key": "layout",
        "label": "Layout dos controles deslizantes",
        "type": "select",
        "default": "horizontal"
      }
    ]
  },
  {
    "type": "app-volume",
    "cat": "Control Deck",
    "name": "Volume do aplicativo",
    "desc": "Um controle de volume fixado para um aplicativo.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "application",
        "label": "Aplicativo",
        "type": "control-target",
        "default": ""
      },
      {
        "key": "layout",
        "label": "Layout dos controles deslizantes",
        "type": "select",
        "default": "horizontal"
      }
    ]
  },
  {
    "type": "device-volume",
    "cat": "Control Deck",
    "name": "Volume do dispositivo",
    "desc": "Controla um dispositivo de saída específico de forma independente.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      },
      {
        "key": "layout",
        "label": "Layout dos controles deslizantes",
        "type": "select",
        "default": "horizontal"
      }
    ]
  },
  {
    "type": "audio-balance",
    "cat": "Control Deck",
    "name": "Balanço dos canais",
    "desc": "Controles separados para os canais esquerdo e direito.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "audio-meter",
    "cat": "Control Deck",
    "name": "Níveis de áudio",
    "desc": "Níveis dos canais esquerdo e direito das saídas de som.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "panic-mute",
    "cat": "Control Deck",
    "name": "Silêncio de emergência",
    "desc": "Silencia todas as saídas e microfones do computador com um toque. O segundo toque devolve o estado anterior.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "microphone",
    "cat": "Control Deck",
    "name": "Microfone",
    "desc": "Ganho do microfone, mudo e atividade ao vivo.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "audio-inputs",
    "cat": "Control Deck",
    "name": "Escolha do microfone",
    "desc": "Troca o microfone padrão do Windows e ajusta o ganho de cada um.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "role",
        "label": "Função de áudio do Windows",
        "type": "select",
        "default": "all"
      },
      {
        "key": "layout",
        "label": "Layout",
        "type": "select",
        "default": "vertical"
      },
      {
        "key": "labels",
        "label": "Apelidos dos dispositivos",
        "type": "device-names",
        "default": "",
        "hint": "O apelido aparece só neste cartão. Vazio, fica o nome do Windows."
      }
    ]
  },
  {
    "type": "audio-outputs",
    "cat": "Control Deck",
    "name": "Escolha da saída de som",
    "desc": "Troca a saída padrão do Windows entre caixas de som, fones e HDMI, com volume individual.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "role",
        "label": "Função de áudio do Windows",
        "type": "select",
        "default": "all"
      },
      {
        "key": "layout",
        "label": "Layout",
        "type": "select",
        "default": "vertical"
      },
      {
        "key": "labels",
        "label": "Apelidos dos dispositivos",
        "type": "device-names",
        "default": "",
        "hint": "O apelido aparece só neste cartão. Vazio, fica o nome do Windows."
      }
    ]
  },
  {
    "type": "push-to-talk",
    "cat": "Control Deck",
    "name": "Apertar para falar",
    "desc": "Segure para abrir o microfone; soltar ou desconectar restaura o estado anterior.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "audio-profiles",
    "cat": "Control Deck",
    "name": "Perfis de áudio",
    "desc": "Aplica de uma vez o volume, o mudo e os dispositivos de som. Traz Equilibrado, Chamadas, Música e Noturno, e você cria os seus.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "profiles",
        "label": "Perfis",
        "type": "deck-list",
        "default": [],
        "hint": "Escolher um dispositivo faz o perfil trocar a saída ou o microfone padrão do Windows. Se ele estiver desligado, o cartão avisa e nada muda."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "audio-ducking",
    "cat": "Control Deck",
    "name": "Ducking de áudio",
    "desc": "Reduz o volume do aplicativo enquanto o microfone está ativo.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "level",
        "label": "Volume atenuado (% do original)",
        "type": "number",
        "min": 10,
        "max": 90,
        "default": 25
      }
    ]
  },
  {
    "type": "media-sources",
    "cat": "Control Deck",
    "name": "Fontes de mídia",
    "desc": "Fixa qual player os cartões de mídia controlam, ou segue o que estiver tocando.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "media-remote",
    "cat": "Control Deck",
    "name": "Controle de mídia",
    "desc": "Controla um player selecionado em vez de apenas a sessão de mídia do sistema.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "media-seek",
    "cat": "Control Deck",
    "name": "Posição da reprodução",
    "desc": "Avança ou retrocede na sessão de mídia selecionada.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "media-modes",
    "cat": "Control Deck",
    "name": "Aleatório e repetir",
    "desc": "Aleatório e repetição quando o player selecionado os suportar.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "media-sleep",
    "cat": "Control Deck",
    "name": "Timer para dormir",
    "desc": "Reduz gradualmente o volume do aplicativo selecionado nos últimos 30 segundos, pausa a reprodução e depois restaura o volume.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "control-target",
        "default": ""
      },
      {
        "key": "minutes",
        "label": "Minutos",
        "type": "number",
        "min": 1,
        "max": 180,
        "default": 30
      }
    ]
  },
  {
    "type": "brightness",
    "cat": "Control Deck",
    "name": "Brilho da tela",
    "desc": "Brilho das telas que aceitam controle pelo Windows (DDC/CI ou tela de notebook).",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "device",
        "label": "Dispositivo",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "power-plans",
    "cat": "Control Deck",
    "name": "Planos de energia",
    "desc": "Escolha um plano de energia do computador.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "desktops",
    "cat": "Control Deck",
    "name": "Áreas de trabalho virtuais",
    "desc": "Troca áreas de trabalho virtuais.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "system-keys",
    "cat": "Control Deck",
    "name": "Bloqueio e telas",
    "desc": "Bloqueia o PC ou apaga as telas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Windows, com permissão em Conexões",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "power-controls",
    "cat": "Control Deck",
    "name": "Controles de energia",
    "desc": "Suspende, reinicia ou desliga o PC, com segundo toque e 10 segundos para cancelar.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Windows, com permissão em Conexões",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "pc-listen",
    "cat": "Control Deck",
    "name": "Ouvir o áudio do PC",
    "desc": "Toca no celular o som que sai do PC, pela rede local ou pelo cabo USB.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Saída de som deste PC",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir ouvir o som deste PC por este cartão",
        "type": "bool",
        "default": false,
        "hint": "Inclui tudo o que sai pela caixa de som, como chamadas e avisos."
      },
      {
        "key": "quality",
        "label": "Qualidade",
        "type": "select",
        "default": "high",
        "choices": [
          {
            "value": "high",
            "label": "Alta (cerca de 1,5 Mb/s)"
          },
          {
            "value": "light",
            "label": "Leve, em mono (cerca de 0,4 Mb/s)"
          }
        ]
      }
    ]
  },
  {
    "type": "app-dock",
    "cat": "Control Deck",
    "name": "Dock de aplicativos",
    "desc": "Abre os programas e sites cadastrados em Atalhos.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Atalhos (nenhum selecionado = todos os compatíveis)",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "hotkeys",
    "cat": "Control Deck",
    "name": "Atalhos de teclado",
    "desc": "Envia ao PC as combinações de teclas e comandos cadastrados em Atalhos.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Atalhos (nenhum selecionado = todos os compatíveis)",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "macro-pad",
    "cat": "Control Deck",
    "name": "Pad de macros",
    "desc": "Macros e comandos do Tokibi cadastrados em Atalhos, com teclas escolhidas para este cartão.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Atalhos (nenhum selecionado = todos os compatíveis)",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "window-layouts",
    "cat": "Control Deck",
    "name": "Layouts de janela",
    "desc": "Encaixa a janela em uso em metades, cantos ou no centro da tela.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "project-launcher",
    "cat": "Control Deck",
    "name": "Lançador de projetos",
    "desc": "Abre os programas e projetos cadastrados em Atalhos.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Atalhos (nenhum selecionado = todos os compatíveis)",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "snippets",
    "cat": "Control Deck",
    "name": "Trechos de texto",
    "desc": "Digita um texto guardado no PC na janela em uso. O celular recebe só o nome.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Trechos cifrados neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Trechos deste cartão",
        "type": "pc-items",
        "default": [],
        "hint": "O texto fica cifrado neste PC e não é mostrado de novo. Cada quebra de linha vira Enter."
      },
      {
        "key": "control",
        "label": "Permitir digitar por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "presentation",
    "cat": "Control Deck",
    "name": "Controle remoto de apresentação",
    "desc": "Passa slides e controla a apresentação aberta no PC.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "display-profiles",
    "cat": "Control Deck",
    "name": "Cenas de brilho",
    "desc": "Aplica um brilho pronto em todas as telas compatíveis. Traz Noite, Leitura, Trabalho e Claro, e você cria as suas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "scenes",
        "label": "Cenas",
        "type": "deck-list",
        "default": []
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "focus-profile",
    "cat": "Control Deck",
    "name": "Perfis de foco",
    "desc": "Escolha durações para a próxima sessão do Pomodoro compartilhado.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`focus`/`ritual`/`weather`/`dev_panel`/`music_webview`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "profiles",
        "label": "Perfis",
        "type": "rows",
        "default": ["Foco | 25 | 5 | 4 | 15", "Estudo | 50 | 10 | 3 | 20", "Leitura | 15 | 3"],
        "hint": "Cada perfil vira um botão. A pausa longa entra depois do número de focos que você escolher."
      }
    ]
  },
  {
    "type": "meeting-controls",
    "cat": "Control Deck",
    "name": "Controles de reunião",
    "desc": "Envia à reunião aberta os atalhos padrão de microfone, câmera, compartilhamento, mão e saída.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Atalhos do Teams, do Zoom e do Meet",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "app",
        "label": "Reunião controlada",
        "type": "select",
        "default": "auto",
        "hint": "No Meet, a aba da reunião precisa estar à frente na janela do navegador. Atalhos alterados no aplicativo não são reconhecidos."
      },
      {
        "key": "buttons",
        "label": "Botões",
        "type": "multi",
        "default": ["mic", "camera", "share", "hand", "leave"],
        "choices": [
          { "value": "mic", "label": "Microfone" },
          { "value": "camera", "label": "Câmera" },
          { "value": "share", "label": "Compartilhar" },
          { "value": "hand", "label": "Mão" },
          { "value": "leave", "label": "Sair" }
        ]
      }
    ]
  },
  {
    "type": "discord-controls",
    "cat": "Control Deck",
    "name": "Controles do Discord",
    "desc": "Silencia e ensurdece no Discord. Sem a conexão, usa os atalhos padrão dele e não mostra a situação.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Aplicativo do Discord neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Seu aplicativo do Discord",
        "type": "discord-link",
        "default": "",
        "hint": "Em discord.com/developers/applications, crie um aplicativo. Em OAuth2, adicione o redirecionamento http://localhost e copie o Client ID e o Client Secret. O Discord só libera esse acesso ao dono do aplicativo e às pessoas convidadas como testadoras."
      }
    ]
  },
  {
    "type": "meeting-profile",
    "cat": "Control Deck",
    "name": "Perfis de reunião",
    "desc": "Prepara o PC para a reunião em um toque e, no fim, devolve o microfone e o volume ao que eram.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Som e mídia deste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "mic",
        "label": "Microfone ao começar",
        "type": "select",
        "default": "mute",
        "choices": [
          { "value": "mute", "label": "Fechar" },
          { "value": "open", "label": "Abrir" },
          { "value": "keep", "label": "Não mudar" }
        ]
      },
      {
        "key": "volume",
        "label": "Volume do PC (%, 0 = não mudar)",
        "type": "number",
        "min": 0,
        "max": 100,
        "step": 5,
        "default": 0
      },
      {
        "key": "pause",
        "label": "Pausar a música",
        "type": "bool",
        "default": true
      },
      {
        "key": "openLink",
        "label": "Abrir a reunião da agenda",
        "type": "bool",
        "default": false,
        "hint": "Abre no PC a reunião em andamento ou a que começa em até 15 minutos."
      },
      {
        "key": "links",
        "label": "Calendários ligados ao Painel",
        "type": "calendar-links",
        "default": "",
        "hint": "No Google Agenda: Configurações do calendário, Endereço secreto no formato iCal. No Outlook: Configurações, Calendário, Calendários compartilhados, Publicar, link ICS. O endereço fica cifrado neste PC."
      }
    ]
  },
  {
    "type": "task-runner",
    "cat": "Control Deck",
    "name": "Build e testes",
    "desc": "Roda os testes do código do Tokibi. Não é mais oferecido: o Pad de scripts faz o mesmo com os seus arquivos.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "retired": true,
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "dev-servers",
    "cat": "Control Deck",
    "name": "Servidores do Tokibi",
    "desc": "Mostra por onde os aparelhos acessam o Tokibi e liga ou desliga a rede local.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "services",
    "cat": "Control Deck",
    "name": "Serviços do computador",
    "desc": "Mostra se os serviços do Windows escolhidos estão ativos. Pode iniciar, parar e reiniciar os que o Windows permitir.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Serviços do Windows",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Serviços deste cartão",
        "type": "pc-services",
        "default": []
      },
      {
        "key": "control",
        "label": "Permitir iniciar, parar e reiniciar",
        "type": "bool",
        "default": false,
        "hint": "A maioria dos serviços exige o Tokibi aberto como administrador. Sem isso, o Windows recusa e o cartão avisa."
      }
    ]
  },
  {
    "type": "workflow-runner",
    "cat": "Control Deck",
    "name": "Workflows do GitHub",
    "desc": "Mostra a última execução dos workflows escolhidos e pode iniciar os que aceitam início manual.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "GitHub CLI deste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Workflows deste cartão",
        "type": "workflows",
        "default": [],
        "hint": "Usa a conta do GitHub ligada em Conexões."
      },
      {
        "key": "branch",
        "label": "Ramo (vazio = o padrão do repositório)",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir iniciar workflows",
        "type": "bool",
        "default": false,
        "hint": "O arquivo do workflow precisa ter o gatilho workflow_dispatch."
      }
    ]
  },
  {
    "type": "script-pad",
    "cat": "Control Deck",
    "name": "Pad de scripts",
    "desc": "Roda os scripts que você autorizou neste PC, como build, testes ou backup, e mostra o resultado.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Nativo / Core existente",
    "source": "Scripts autorizados neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Scripts deste cartão",
        "type": "pc-items",
        "default": [],
        "hint": "Só arquivos .ps1, .bat e .cmd escolhidos na janela do Windows podem rodar. Se o arquivo mudar, ele para até você autorizar de novo."
      },
      {
        "key": "control",
        "label": "Permitir executar por este cartão",
        "type": "bool",
        "default": false
      },
      {
        "key": "confirm",
        "label": "Pedir segundo toque",
        "type": "bool",
        "default": true,
        "hint": "A placa só mostra as teclas com esta opção desligada."
      }
    ]
  },
  {
    "type": "soundboard",
    "cat": "Control Deck",
    "name": "Mesa de efeitos sonoros",
    "desc": "Toca os seus sons e seis efeitos prontos na saída de som padrão do PC.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "sounds",
        "label": "Sons",
        "type": "deck-list",
        "default": [],
        "hint": "Aceita MP3, WAV, M4A, AAC, WMA, FLAC, OGG e OPUS. Tocar de novo em um arquivo que ainda soa faz ele parar. Os arquivos ficam onde estão: se mudar um de lugar, escolha de novo."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "radio",
    "cat": "Control Deck",
    "name": "Rádio na internet",
    "desc": "Toca no PC as estações de rádio escritas no cartão, com volume próprio.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Endereços escritos no cartão",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "stations",
        "label": "Estações",
        "type": "rows",
        "default": [],
        "hint": "Escreva o nome da rádio e clique em Procurar. A busca usa o catálogo público Radio Browser."
      },
      {
        "key": "view",
        "label": "Visualização",
        "type": "select",
        "default": "grid",
        "choices": [
          {
            "value": "grid",
            "label": "Grade"
          },
          {
            "value": "list",
            "label": "Lista"
          }
        ]
      }
    ]
  },
  {
    "type": "playlists",
    "cat": "Control Deck",
    "name": "Abrir playlists",
    "desc": "Abre os links de playlists selecionados no navegador do Windows.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Atalhos de URL do Painel",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Atalhos de playlist",
        "type": "shortcuts",
        "default": []
      }
    ]
  },
  {
    "type": "audio-routing",
    "cat": "Control Deck",
    "name": "Foco de aplicativo",
    "desc": "Destaca um aplicativo: Solo silencia os outros e Foco abaixa o volume deles. Não muda a saída de som de cada aplicativo.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "external-mixer",
    "cat": "Control Deck",
    "name": "Mixer externo",
    "desc": "Controles deslizantes que enviam o nível para um mixer por MIDI ou OSC. Mostra a última posição enviada pelo Tokibi.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Saída MIDI ou OSC",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "mode",
        "label": "Enviar por",
        "type": "select",
        "default": "midi",
        "choices": [{ "value": "midi", "label": "MIDI" }, { "value": "osc", "label": "OSC" }]
      },
      {
        "key": "output",
        "label": "Saída MIDI",
        "type": "midi-output",
        "default": ""
      },
      {
        "key": "target",
        "label": "Destino OSC, como 192.168.0.10:9000",
        "type": "text",
        "default": "127.0.0.1:9000"
      },
      {
        "key": "pads",
        "label": "Controles",
        "type": "rows",
        "default": [],
        "hint": "Os números e os endereços estão no manual do mixer. No MIDI, o controle 7 costuma ser o volume do canal."
      },
      {
        "key": "vertical",
        "label": "Controles na vertical",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "midi-pad",
    "cat": "Control Deck",
    "name": "Pad MIDI",
    "desc": "Botões que enviam notas, controles e programas para uma saída MIDI do PC.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Saída MIDI deste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "output",
        "label": "Saída MIDI",
        "type": "midi-output",
        "default": ""
      },
      {
        "key": "pads",
        "label": "Pads",
        "type": "rows",
        "default": [],
        "hint": "Força é a intensidade da nota. Em um controle, o segundo número é o valor enviado."
      }
    ]
  },
  {
    "type": "osc-pad",
    "cat": "Control Deck",
    "name": "Pad OSC",
    "desc": "Botões que enviam mensagens OSC para um programa deste PC ou da rede local.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OSC por UDP",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "target",
        "label": "Destino, como 192.168.0.10:9000",
        "type": "text",
        "default": "127.0.0.1:9000",
        "hint": "Só este PC ou um endereço da rede local."
      },
      {
        "key": "pads",
        "label": "Pads",
        "type": "rows",
        "default": [],
        "hint": "Os endereços estão no manual do programa que recebe. Separe mais de um valor com espaço."
      }
    ]
  },
  {
    "type": "meeting-status",
    "cat": "Control Deck",
    "name": "Status da reunião",
    "desc": "Mostra se o microfone e a câmera estão em uso.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador Windows",
    "source": "Uso do microfone e da câmera informado pelo Windows",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "obs-mixer",
    "cat": "Control Deck",
    "name": "Mixer do OBS",
    "desc": "Volume e mudo das entradas de áudio do OBS.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-scenes",
    "cat": "Control Deck",
    "name": "Cenas do OBS",
    "desc": "Troca a cena no ar do OBS.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-sources",
    "cat": "Control Deck",
    "name": "Fontes do OBS",
    "desc": "Mostra ou oculta as fontes da cena atual.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-recording",
    "cat": "Control Deck",
    "name": "Gravação e transmissão do OBS",
    "desc": "Grava, pausa e transmite, com o tempo decorrido.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false,
        "hint": "Entrar e sair do ar pede um segundo toque."
      }
    ]
  },
  {
    "type": "obs-replay",
    "cat": "Control Deck",
    "name": "Replay buffer do OBS",
    "desc": "Liga, desliga e salva o replay do OBS.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-transition",
    "cat": "Control Deck",
    "name": "Transição do OBS",
    "desc": "Escolhe a transição entre cenas e a duração dela.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-camera",
    "cat": "Control Deck",
    "name": "Câmera virtual do OBS",
    "desc": "Liga ou desliga a câmera virtual do OBS.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "OBS deste PC, pelo servidor WebSocket",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "link",
        "label": "Conexão com o OBS deste PC",
        "type": "obs-link",
        "default": "",
        "hint": "Vale para todos os cartões do OBS. A porta e a senha estão no OBS, em Ferramentas › Configurações do servidor WebSocket. A senha fica no Cofre do Windows."
      },
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "media-queue",
    "cat": "Control Deck",
    "name": "Fila do Spotify",
    "desc": "Mostra o que toca no Spotify e as próximas faixas. Tocar em uma faixa avança a fila até ela.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Spotify, com a sua conta Premium",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com o Spotify",
        "type": "spotify-link",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir trocar de faixa por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "plex-queue",
    "cat": "Control Deck",
    "name": "Fila do Plex",
    "desc": "Mostra o que um player do Plex toca e as próximas faixas. Tocar em uma faixa pula para ela.",
    "w": 6,
    "h": 4,
    "minW": 4,
    "minH": 4,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Servidor Plex",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com o Plex",
        "type": "plex-link",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "live-select",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir trocar de faixa por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "plex-playlists",
    "cat": "Control Deck",
    "name": "Playlists do Plex",
    "desc": "Lista as playlists do servidor Plex e inicia uma delas em um player aberto.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Servidor Plex",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com o Plex",
        "type": "plex-link",
        "default": ""
      },
      {
        "key": "player",
        "label": "Player",
        "type": "live-select",
        "default": ""
      },
      {
        "key": "ids",
        "label": "Playlists mostradas (nenhuma marcada = todas)",
        "type": "plex-playlists",
        "default": []
      },
      {
        "key": "control",
        "label": "Permitir tocar playlists por este cartão",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "media-favorites",
    "cat": "Control Deck",
    "name": "Favoritos do Spotify",
    "desc": "Mostra a faixa atual do Spotify e pode salvá-la ou removê-la das suas músicas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Spotify, com a sua conta Premium",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = padrão)",
        "type": "text",
        "default": ""
      },
      {
        "key": "link",
        "label": "Conexão com o Spotify",
        "type": "spotify-link",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir salvar e remover músicas",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "meeting-timer",
    "cat": "Control Deck",
    "name": "Timer de reunião",
    "desc": "Conta o tempo da reunião, continua após reiniciar e destaca o tempo extra.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Nativo / Core existente",
    "source": "Dados que o Tokibi já mantém neste PC",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "minutes",
        "label": "Duração prevista (minutos)",
        "type": "number",
        "min": 1,
        "max": 600,
        "default": 30
      },
      {
        "key": "timerId",
        "label": "Nome da contagem",
        "type": "text",
        "default": "default",
        "hint": "Cartões com o mesmo nome contam juntos."
      }
    ]
  },
  {
    "type": "companion",
    "cat": "Pessoal",
    "name": "Companion Tokibi",
    "desc": "Exibe o Tokibi (ou Nori/Mochi/Susu) em Pixel Art 1:1 reativo a música, foco e IA.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 1 · Base Tokibi",
    "status": "Nativo / Core existente",
    "source": "Core (`companion-v1` + spritesheets 1:1)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "showStatus",
        "label": "Mostrar estado ativo",
        "type": "bool",
        "default": true
      },
      {
        "key": "reactMusic",
        "label": "Dançar quando houver música",
        "type": "bool",
        "default": true
      }
    ]
  }
];

/** Widgets que podem ser adicionados. Os que saíram do catálogo ficam de fora, mas seguem nas páginas salvas. */
export const GADGETS_ADDABLE_WIDGETS: readonly GadgetsCatalogItem[] = GADGETS_WIDGET_CATALOG.filter((item) => !item.retired);

/** Conjunto oficial com os `31` modelos de páginas pré-prontas (`Página em branco` + `30` layouts `12×6`). */
export const GADGETS_PAGE_TEMPLATES: readonly GadgetsPageTemplateSpec[] = [
  {
    "id": "blank",
    "title": "Página em branco",
    "icon": "+",
    "desc": "Comece com uma grade vazia 12×6.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": []
  },
  {
    "id": "home",
    "title": "Início",
    "icon": "🏠",
    "desc": "Relógio, clima, reprodução atual e blocos do PC.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "clock",
        "title": "Relógio",
        "sub": "6×4",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 4,
        "options": {
          "status": true,
          "weather": true
        }
      },
      {
        "type": "media",
        "title": "Tocando agora",
        "sub": "6×4",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 4,
        "options": {}
      },
      {
        "type": "stat",
        "title": "Bloco de métrica",
        "sub": "CPU",
        "x": 0,
        "y": 4,
        "w": 3,
        "h": 2,
        "options": {
          "metric": "cpu"
        }
      },
      {
        "type": "stat",
        "title": "Bloco de métrica",
        "sub": "GPU",
        "x": 3,
        "y": 4,
        "w": 3,
        "h": 2,
        "options": {
          "metric": "gpu"
        }
      },
      {
        "type": "stat",
        "title": "Bloco de métrica",
        "sub": "RAM",
        "x": 6,
        "y": 4,
        "w": 3,
        "h": 2,
        "options": {
          "metric": "ram"
        }
      },
      {
        "type": "stat",
        "title": "Bloco de métrica",
        "sub": "NET",
        "x": 9,
        "y": 4,
        "w": 3,
        "h": 2,
        "options": {
          "metric": "net"
        }
      }
    ]
  },
  {
    "id": "ai",
    "title": "Cotas de IA",
    "icon": "✳️",
    "desc": "Limites de uso do Claude e do Codex.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "quotas",
        "title": "Cotas de IA",
        "sub": "12×6",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 6,
        "options": {
          "providers": [
            "claude",
            "codex",
            "antigravity"
          ],
          "rotate": true,
          "pageSize": 2,
          "rotateInterval": 8
        }
      }
    ]
  },
  {
    "id": "codexbar",
    "title": "CodexBar",
    "icon": "🧭",
    "desc": "Cotas de provedores de IA, horários de renovação e taxas de consumo do CodexBar.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "quotas",
        "title": "Cotas de IA",
        "sub": "12×6",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 6,
        "options": {
          "providers": [
            "claude",
            "codex",
            "antigravity"
          ],
          "rotate": true,
          "pageSize": 2,
          "rotateInterval": 8
        }
      }
    ]
  },
  {
    "id": "work",
    "title": "Sessões",
    "icon": "🤖",
    "desc": "Sessões de codificação com IA e GitHub.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "sessions",
        "title": "Sessões de IA",
        "sub": "7×6",
        "x": 0,
        "y": 0,
        "w": 7,
        "h": 6,
        "options": {}
      },
      {
        "type": "github",
        "title": "GitHub",
        "sub": "5×6",
        "x": 7,
        "y": 0,
        "w": 5,
        "h": 6,
        "options": {}
      }
    ]
  },
  {
    "id": "system",
    "title": "Sistema",
    "icon": "📊",
    "desc": "Gráficos de CPU, GPU, memória e rede.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "chart",
        "title": "Gráfico",
        "sub": "CPU",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {
          "metrics": [
            "cpu"
          ]
        }
      },
      {
        "type": "chart",
        "title": "Gráfico",
        "sub": "GPU",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {
          "metrics": [
            "gpu"
          ]
        }
      },
      {
        "type": "meters",
        "title": "Memória & discos",
        "sub": "6×3",
        "x": 0,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "chart",
        "title": "Gráfico",
        "sub": "DOWN+UP",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {
          "metrics": [
            "down",
            "up"
          ]
        }
      }
    ]
  },
  {
    "id": "procs",
    "title": "Processos",
    "icon": "⚙️",
    "desc": "Aplicativos mais pesados, encerre uma instância ou todas.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "processes",
        "title": "Processos",
        "sub": "12×6",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 6,
        "options": {}
      }
    ]
  },
  {
    "id": "deck",
    "title": "Atalhos",
    "icon": "🎛️",
    "desc": "Teclas no estilo Stream Deck.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "shortcuts",
        "title": "Grade de atalhos",
        "sub": "12×6",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 6,
        "options": {
          "columns": 4
        }
      }
    ]
  },
  {
    "id": "music",
    "title": "Música",
    "icon": "🎵",
    "desc": "Cartão grande de reprodução atual com relógio e previsão.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "media",
        "title": "Tocando agora",
        "sub": "8×6",
        "x": 0,
        "y": 0,
        "w": 8,
        "h": 6,
        "options": {}
      },
      {
        "type": "clock",
        "title": "Relógio",
        "sub": "4×2",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {
          "status": false,
          "weather": false
        }
      },
      {
        "type": "forecast",
        "title": "Previsão",
        "sub": "daily",
        "x": 8,
        "y": 2,
        "w": 4,
        "h": 4,
        "options": {
          "mode": "daily"
        }
      }
    ]
  },
  {
    "id": "clock",
    "title": "Relógio",
    "icon": "🕰️",
    "desc": "Relógio em tela cheia com relógios mundiais.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "clock",
        "title": "Relógio",
        "sub": "12×4",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 4,
        "options": {
          "status": false,
          "weather": true
        }
      },
      {
        "type": "worldclock",
        "title": "Relógios mundiais",
        "sub": "12×2",
        "x": 0,
        "y": 4,
        "w": 12,
        "h": 2,
        "options": {}
      }
    ]
  },
  {
    "id": "focus",
    "title": "Foco",
    "icon": "🍅",
    "desc": "Timer Pomodoro, nota e relógio.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "pomodoro",
        "title": "Pomodoro",
        "sub": "5×6",
        "x": 0,
        "y": 0,
        "w": 5,
        "h": 6,
        "options": {}
      },
      {
        "type": "note",
        "title": "Nota",
        "sub": "7×4",
        "x": 5,
        "y": 0,
        "w": 7,
        "h": 4,
        "options": {
          "text": "Today:\n• \n• \n• "
        }
      },
      {
        "type": "clock",
        "title": "Relógio",
        "sub": "7×2",
        "x": 5,
        "y": 4,
        "w": 7,
        "h": 2,
        "options": {
          "status": false,
          "weather": false
        }
      }
    ]
  },
  {
    "id": "world",
    "title": "Mundo",
    "icon": "🌍",
    "desc": "Relógios mundiais, previsão e calendário.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "worldclock",
        "title": "Relógios mundiais",
        "sub": "12×2",
        "x": 0,
        "y": 0,
        "w": 12,
        "h": 2,
        "options": {}
      },
      {
        "type": "forecast",
        "title": "Previsão",
        "sub": "hourly",
        "x": 0,
        "y": 2,
        "w": 8,
        "h": 4,
        "options": {
          "mode": "hourly"
        }
      },
      {
        "type": "calendar",
        "title": "Calendário",
        "sub": "4×4",
        "x": 8,
        "y": 2,
        "w": 4,
        "h": 4,
        "options": {}
      }
    ]
  },
  {
    "id": "dashboard",
    "title": "Dashboard",
    "icon": "🧭",
    "desc": "Medidores, relógio, mídia e algumas teclas.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "clock",
        "title": "Relógio",
        "sub": "4×3",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {
          "status": false,
          "weather": true
        }
      },
      {
        "type": "gauge",
        "title": "Medidor",
        "sub": "CPU",
        "x": 4,
        "y": 0,
        "w": 2,
        "h": 3,
        "options": {
          "metric": "cpu"
        }
      },
      {
        "type": "gauge",
        "title": "Medidor",
        "sub": "GPU",
        "x": 6,
        "y": 0,
        "w": 2,
        "h": 3,
        "options": {
          "metric": "gpu"
        }
      },
      {
        "type": "gauge",
        "title": "Medidor",
        "sub": "RAM",
        "x": 8,
        "y": 0,
        "w": 2,
        "h": 3,
        "options": {
          "metric": "ram"
        }
      },
      {
        "type": "stat",
        "title": "Bloco de métrica",
        "sub": "NET",
        "x": 10,
        "y": 0,
        "w": 2,
        "h": 3,
        "options": {
          "metric": "net"
        }
      },
      {
        "type": "media",
        "title": "Tocando agora",
        "sub": "6×3",
        "x": 0,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "shortcuts",
        "title": "Grade de atalhos",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {
          "columns": 3
        }
      }
    ]
  },
  {
    "id": "devops",
    "title": "DevOps",
    "icon": "🛠️",
    "desc": "Comandos, sessões e GitHub. Escolha um script em cada cartão Comando.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "command",
        "title": "Comando",
        "sub": "Escolha um script",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {
          "title": "Contêineres"
        }
      },
      {
        "type": "command",
        "title": "Comando",
        "sub": "Escolha um script",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {
          "title": "Espaço livre"
        }
      },
      {
        "type": "gauge",
        "title": "Medidor",
        "sub": "CPU",
        "x": 8,
        "y": 0,
        "w": 2,
        "h": 2,
        "options": {
          "metric": "cpu"
        }
      },
      {
        "type": "gauge",
        "title": "Medidor",
        "sub": "RAM",
        "x": 10,
        "y": 0,
        "w": 2,
        "h": 2,
        "options": {
          "metric": "ram"
        }
      },
      {
        "type": "sessions",
        "title": "Sessões de IA",
        "sub": "7×4",
        "x": 0,
        "y": 2,
        "w": 7,
        "h": 4,
        "options": {}
      },
      {
        "type": "github",
        "title": "GitHub",
        "sub": "5×4",
        "x": 7,
        "y": 2,
        "w": 5,
        "h": 4,
        "options": {}
      }
    ]
  },
  {
    "id": "feeds",
    "title": "Feeds",
    "icon": "📡",
    "desc": "Valores e notificações enviados pela API de webhook.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/temperature",
        "x": 0,
        "y": 0,
        "w": 3,
        "h": 2,
        "options": {
          "key": "temperature",
          "title": "Room",
          "unit": "°C"
        }
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/build",
        "x": 3,
        "y": 0,
        "w": 3,
        "h": 2,
        "options": {
          "key": "build",
          "title": "Build"
        }
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/deploy",
        "x": 6,
        "y": 0,
        "w": 3,
        "h": 2,
        "options": {
          "key": "deploy",
          "title": "Deploy"
        }
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/progress",
        "x": 9,
        "y": 0,
        "w": 3,
        "h": 2,
        "options": {
          "key": "progress",
          "title": "Progress",
          "style": "gauge",
          "unit": "%"
        }
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/todo",
        "x": 0,
        "y": 2,
        "w": 6,
        "h": 4,
        "options": {
          "key": "todo",
          "title": "To do",
          "style": "list"
        }
      },
      {
        "type": "inbox",
        "title": "Notificações",
        "sub": "6×4",
        "x": 6,
        "y": 2,
        "w": 6,
        "h": 4,
        "options": {}
      }
    ]
  },
  {
    "id": "ambient",
    "title": "Ambiente",
    "icon": "🌅",
    "desc": "Relógio analógico, sol e lua, qualidade do ar, uma frase e o clima da semana.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "analog",
        "title": "Relógio analógico",
        "sub": "4×6",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {
          "numbers": true
        }
      },
      {
        "type": "sun",
        "title": "Sol e lua",
        "sub": "4×3",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "air",
        "title": "Condições do ar",
        "sub": "4×3",
        "x": 4,
        "y": 3,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "quote",
        "title": "Frase",
        "sub": "4×3",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "forecast",
        "title": "Previsão",
        "sub": "daily",
        "x": 8,
        "y": 3,
        "w": 4,
        "h": 3,
        "options": {
          "mode": "daily"
        }
      }
    ]
  },
  {
    "id": "markets",
    "title": "Mercados",
    "icon": "💱",
    "desc": "Taxas de câmbio, preços de cripto e Hacker News.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "exchange",
        "title": "Taxas de câmbio",
        "sub": "6×3",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "crypto",
        "title": "Preços de cripto",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "hackernews",
        "title": "Hacker News",
        "sub": "12×3",
        "x": 0,
        "y": 3,
        "w": 12,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "daily",
    "title": "Diário",
    "icon": "✅",
    "desc": "Lista de tarefas, progresso do tempo, um timer rápido, um cronômetro e um contador.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "checklist",
        "title": "Lista de tarefas",
        "sub": "4×6",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {}
      },
      {
        "type": "progress",
        "title": "Progresso do tempo",
        "sub": "4×3",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "timer",
        "title": "Timer rápido",
        "sub": "4×3",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "counter",
        "title": "Contador",
        "sub": "3×3",
        "x": 4,
        "y": 3,
        "w": 3,
        "h": 3,
        "options": {}
      },
      {
        "type": "stopwatch",
        "title": "Cronômetro",
        "sub": "5×3",
        "x": 7,
        "y": 3,
        "w": 5,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "status",
    "title": "Status",
    "icon": "🎯",
    "desc": "Anéis de cota, bateria do telefone, principais processos, volume e sessões.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "quotaring",
        "title": "Anel de cota",
        "sub": "3×3",
        "x": 0,
        "y": 0,
        "w": 3,
        "h": 3,
        "options": {
          "provider": "claude",
          "limit": "0"
        }
      },
      {
        "type": "quotaring",
        "title": "Anel de cota",
        "sub": "3×3",
        "x": 3,
        "y": 0,
        "w": 3,
        "h": 3,
        "options": {
          "provider": "claude",
          "limit": "1"
        }
      },
      {
        "type": "quotaring",
        "title": "Anel de cota",
        "sub": "3×3",
        "x": 6,
        "y": 0,
        "w": 3,
        "h": 3,
        "options": {
          "provider": "codex",
          "limit": "0"
        }
      },
      {
        "type": "battery",
        "title": "Bateria do telefone",
        "sub": "3×3",
        "x": 9,
        "y": 0,
        "w": 3,
        "h": 3,
        "options": {}
      },
      {
        "type": "topprocs",
        "title": "Principais processos",
        "sub": "5×3",
        "x": 0,
        "y": 3,
        "w": 5,
        "h": 3,
        "options": {}
      },
      {
        "type": "volume",
        "title": "Volume",
        "sub": "2×3",
        "x": 5,
        "y": 3,
        "w": 2,
        "h": 3,
        "options": {}
      },
      {
        "type": "sessions",
        "title": "Sessões de IA",
        "sub": "5×3",
        "x": 7,
        "y": 3,
        "w": 5,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "calm",
    "title": "Tranquilidade",
    "icon": "🫁",
    "desc": "Exercício de respiração, um mostrador de relógio e uma frase.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "breathe",
        "title": "Respirar",
        "sub": "7×6",
        "x": 0,
        "y": 0,
        "w": 7,
        "h": 6,
        "options": {}
      },
      {
        "type": "analog",
        "title": "Relógio analógico",
        "sub": "5×4",
        "x": 7,
        "y": 0,
        "w": 5,
        "h": 4,
        "options": {}
      },
      {
        "type": "quote",
        "title": "Frase",
        "sub": "5×2",
        "x": 7,
        "y": 4,
        "w": 5,
        "h": 2,
        "options": {}
      }
    ]
  },
  {
    "id": "nightstand",
    "title": "Criado-mudo",
    "icon": "🛏️",
    "desc": "A hora por extenso, a lua, o clima de amanhã e a bateria do telefone.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "wordclock",
        "title": "Relógio por extenso",
        "sub": "8×4",
        "x": 0,
        "y": 0,
        "w": 8,
        "h": 4,
        "options": {}
      },
      {
        "type": "moon",
        "title": "Lua",
        "sub": "4×2",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {}
      },
      {
        "type": "chargecare",
        "title": "Cuidado com a bateria",
        "sub": "4×2",
        "x": 8,
        "y": 2,
        "w": 4,
        "h": 2,
        "options": {}
      },
      {
        "type": "forecast",
        "title": "Previsão",
        "sub": "12×2",
        "x": 0,
        "y": 4,
        "w": 12,
        "h": 2,
        "options": {}
      }
    ]
  },
  {
    "id": "planner",
    "title": "Planejador",
    "icon": "🗓️",
    "desc": "Próximo evento, este mês, a agenda e uma lista de tarefas diária.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "nextup",
        "title": "A seguir",
        "sub": "4×3",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "calendar",
        "title": "Calendário",
        "sub": "4×3",
        "x": 0,
        "y": 3,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "agenda",
        "title": "Agenda",
        "sub": "4×6",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {}
      },
      {
        "type": "checklist",
        "title": "Lista de tarefas",
        "sub": "Today",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {
          "title": "Today",
          "daily": true
        }
      }
    ]
  },
  {
    "id": "automation",
    "title": "Automação",
    "icon": "⚡",
    "desc": "Suas regras e o que elas enviam: aviso no ar, valores de webhook e a caixa de notificações.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "rules",
        "title": "Regras",
        "sub": "4×6",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {}
      },
      {
        "type": "onair",
        "title": "No ar",
        "sub": "4×2",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {}
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/temperature",
        "x": 4,
        "y": 2,
        "w": 2,
        "h": 2,
        "options": {
          "key": "temperature",
          "title": "Temperature",
          "unit": "°C"
        }
      },
      {
        "type": "push",
        "title": "Valor enviado",
        "sub": "push/build",
        "x": 6,
        "y": 2,
        "w": 2,
        "h": 2,
        "options": {
          "key": "build",
          "title": "Build"
        }
      },
      {
        "type": "batteries",
        "title": "Baterias de dispositivos",
        "sub": "4×2",
        "x": 4,
        "y": 4,
        "w": 4,
        "h": 2,
        "options": {}
      },
      {
        "type": "inbox",
        "title": "Notificações",
        "sub": "4×6",
        "x": 8,
        "y": 0,
        "w": 4,
        "h": 6,
        "options": {}
      }
    ]
  },
  {
    "id": "weekend",
    "title": "Fim de semana",
    "icon": "🏖️",
    "desc": "Clima dos próximos dias, música, a lua, a hora ao redor do mundo e uma frase.",
    "wave": "Onda 1 · Base Tokibi",
    "widgets": [
      {
        "type": "forecast",
        "title": "Previsão",
        "sub": "6×3",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "media",
        "title": "Tocando agora",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "moon",
        "title": "Lua",
        "sub": "4×3",
        "x": 0,
        "y": 3,
        "w": 4,
        "h": 3,
        "options": {}
      },
      {
        "type": "analog",
        "title": "Relógio analógico",
        "sub": "3×3",
        "x": 4,
        "y": 3,
        "w": 3,
        "h": 3,
        "options": {}
      },
      {
        "type": "quote",
        "title": "Frase",
        "sub": "5×3",
        "x": 7,
        "y": 3,
        "w": 5,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "focuswork",
    "title": "Trabalho profundo",
    "icon": "🎧",
    "desc": "Um timer de foco, o próximo evento do calendário, as sessões de IA e sua cota.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "pomodoro",
        "title": "Pomodoro",
        "sub": "4×4",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 4,
        "options": {}
      },
      {
        "type": "nextup",
        "title": "A seguir",
        "sub": "4×2",
        "x": 0,
        "y": 4,
        "w": 4,
        "h": 2,
        "options": {}
      },
      {
        "type": "sessions",
        "title": "Sessões de IA",
        "sub": "5×6",
        "x": 4,
        "y": 0,
        "w": 5,
        "h": 6,
        "options": {}
      },
      {
        "type": "quotaring",
        "title": "Anel de cota",
        "sub": "3×3",
        "x": 9,
        "y": 0,
        "w": 3,
        "h": 3,
        "options": {}
      },
      {
        "type": "rules",
        "title": "Regras",
        "sub": "3×3",
        "x": 9,
        "y": 3,
        "w": 3,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "audio-deck",
    "title": "Painel de áudio",
    "icon": "🎛️",
    "desc": "Painel de áudio com controles configuráveis.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "audio-mixer",
        "title": "Mixer de aplicativos",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "microphone",
        "title": "Microfone",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "media-remote",
        "title": "Controle de mídia",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "stream-deck",
    "title": "Painel de transmissão",
    "icon": "🎛️",
    "desc": "Cenas, mixer e gravação do OBS. Ligue o controle em cada cartão para usar os botões.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "obs-scenes",
        "title": "Cenas do OBS",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "obs-mixer",
        "title": "Mixer do OBS",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "obs-recording",
        "title": "Gravação e transmissão do OBS",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "meeting-deck",
    "title": "Painel de reunião",
    "icon": "🎛️",
    "desc": "Painel de reunião com controles configuráveis.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "meeting-controls",
        "title": "Controles de reunião",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "meeting-status",
        "title": "Status da reunião",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "meeting-timer",
        "title": "Timer de reunião",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "development-deck",
    "title": "Painel de desenvolvimento",
    "icon": "🎛️",
    "desc": "Painel de desenvolvimento com controles configuráveis.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "script-pad",
        "title": "Pad de scripts",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "dev-servers",
        "title": "Servidores de desenvolvimento",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "docker",
        "title": "Docker",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "music-deck",
    "title": "Painel de música",
    "icon": "🎛️",
    "desc": "Painel de música com controles configuráveis.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "media-remote",
        "title": "Controle de mídia",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "media-queue",
        "title": "Fila do Spotify",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "soundboard",
        "title": "Mesa de efeitos sonoros",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  },
  {
    "id": "system-deck",
    "title": "Controles do computador",
    "icon": "🎛️",
    "desc": "Controles do computador com controles configuráveis.",
    "wave": "Onda 2 · Telemetria / Deck",
    "widgets": [
      {
        "type": "app-dock",
        "title": "Dock de aplicativos",
        "sub": "6×6",
        "x": 0,
        "y": 0,
        "w": 6,
        "h": 6,
        "options": {}
      },
      {
        "type": "brightness",
        "title": "Brilho da tela",
        "sub": "6×3",
        "x": 6,
        "y": 0,
        "w": 6,
        "h": 3,
        "options": {}
      },
      {
        "type": "audio-profiles",
        "title": "Perfis de áudio",
        "sub": "6×3",
        "x": 6,
        "y": 3,
        "w": 6,
        "h": 3,
        "options": {}
      }
    ]
  }
];

/** Vínculo declarativo entre um tipo de widget do catálogo e uma dependência externa auditada. */
export interface GadgetsCatalogDependencyRef {
  id: string;
  required: boolean;
  reason?: string;
}

/** Especificação estática de fallback para exibição offline antes do primeiro snapshot Rust. */
export interface GadgetsCatalogDependencyMeta {
  id: string;
  name: string;
  wingetId: string;
  downloadUrl: string;
  postInstallNote: string;
}

/** Dependência combinada pronta para exibição na interface (metadados + status real detectado). */
export interface GadgetsResolvedWidgetDependency extends GadgetsCatalogDependencyMeta {
  installed: boolean;
  status: string;
  lastErrorCode: string | null;
  required: boolean;
  reason: string;
}

/** Dicionário alinhado à permit-list fechada no backend Rust (`WIDGET_DEPENDENCY_SPECS`). */
export const GADGETS_DEPENDENCY_CATALOG: Readonly<Record<string, GadgetsCatalogDependencyMeta>> = {
  github_cli: {
    id: "github_cli",
    name: "GitHub CLI (gh)",
    wingetId: "GitHub.cli",
    downloadUrl: "https://cli.github.com/",
    postInstallNote: "Depois de instalar, ligue a sua conta em Conexões.",
  },
  claude_code: {
    id: "claude_code",
    name: "Claude Code CLI",
    wingetId: "Anthropic.ClaudeCode",
    downloadUrl: "https://docs.anthropic.com/en/docs/claude-code",
    postInstallNote: "Após instalar, abra 'claude' uma vez para autenticar e ative os hooks em Avançado › Telemetria de IA.",
  },
  codex_cli: {
    id: "codex_cli",
    name: "OpenAI Codex CLI",
    wingetId: "OpenAI.Codex",
    downloadUrl: "https://github.com/openai/codex",
    postInstallNote: "Após instalar, faça login no Codex CLI e ative os hooks em Avançado › Telemetria de IA.",
  },
  ollama: {
    id: "ollama",
    name: "Ollama",
    wingetId: "Ollama.Ollama",
    downloadUrl: "https://ollama.com/download",
    postInstallNote: "Permite acompanhar modelos locais ativos no widget de Sessões e usar IA local no Tokibi.",
  },
  docker_desktop: {
    id: "docker_desktop",
    name: "Docker Desktop",
    wingetId: "Docker.DockerDesktop",
    downloadUrl: "https://www.docker.com/products/docker-desktop/",
    postInstallNote: "Abra o Docker Desktop uma vez após a instalação para iniciar o daemon local.",
  },
  obs_studio: {
    id: "obs_studio",
    name: "OBS Studio",
    wingetId: "OBSProject.OBSStudio",
    downloadUrl: "https://obsproject.com/download",
    postInstallNote: "No OBS Studio, habilite Ferramentas › Configurações do Servidor WebSocket (porta padrão 4455).",
  },
  discord: {
    id: "discord",
    name: "Discord",
    wingetId: "Discord.Discord",
    downloadUrl: "https://discord.com/download",
    postInstallNote: "Mantenha o aplicativo Discord aberto no PC para status de voz, mudo e controles.",
  },
  steam: {
    id: "steam",
    name: "Steam",
    wingetId: "Valve.Steam",
    downloadUrl: "https://store.steampowered.com/about/",
    postInstallNote: "Configure sua chave da Steam Web API no Cofre do Tokibi caso queira exibir amigos e atividade.",
  },
  spotify: {
    id: "spotify",
    name: "Spotify",
    wingetId: "Spotify.Spotify",
    downloadUrl: "https://www.spotify.com/download/windows/",
    postInstallNote: "Mantenha o Spotify aberto no computador para fila ao vivo e favoritos.",
  },
  plex: {
    id: "plex",
    name: "Plex",
    wingetId: "Plex.Plex",
    downloadUrl: "https://www.plex.tv/media-server-downloads/",
    postInstallNote: "Requer um Plex Media Server ou player Plex ativo na rede com token pareado.",
  },
  android_adb: {
    id: "android_adb",
    name: "Android Platform Tools (ADB)",
    wingetId: "Google.PlatformTools",
    downloadUrl: "https://developer.android.com/tools/releases/platform-tools",
    postInstallNote: "Usado pelo pareamento USB de baixa latência ('adb reverse') com o Tokibi Companion.",
  },
};

/** Mapeamento dos widgets que dependem de CLI ou aplicativo externo no Windows. */
export const GADGETS_WIDGET_DEPENDENCIES_BY_TYPE: Readonly<Record<string, readonly GadgetsCatalogDependencyRef[]>> = {
  github: [
    { id: "github_cli", required: true, reason: "Consulta PRs, revisões e status do CI localmente sem guardar token no Hub." },
  ],
  "workflow-runner": [
    { id: "github_cli", required: true, reason: "Dispara e acompanha workflows do GitHub Actions com segurança via 'gh'." },
  ],
  quotas: [
    { id: "claude_code", required: false, reason: "Opcional para coletar cotas e limites de sessão do Claude Code." },
    { id: "codex_cli", required: false, reason: "Opcional para coletar cotas e janelas 5h/7d do OpenAI Codex." },
  ],
  codexbar: [
    { id: "claude_code", required: false, reason: "Necessário apenas se você acompanhar cotas do Claude Code nesta barra." },
    { id: "codex_cli", required: false, reason: "Necessário apenas se você acompanhar cotas do Codex CLI nesta barra." },
  ],
  quotaring: [
    { id: "claude_code", required: false, reason: "Necessário apenas para o anel de cota do Claude Code." },
    { id: "codex_cli", required: false, reason: "Necessário apenas para o anel de cota do Codex CLI." },
  ],
  sessions: [
    { id: "claude_code", required: false, reason: "Monitora sessões ativas e hooks de estado do Claude Code." },
    { id: "codex_cli", required: false, reason: "Monitora sessões ativas e hooks do OpenAI Codex." },
    { id: "ollama", required: false, reason: "Exibe modelos locais carregados via Ollama quando instalado." },
  ],
  docker: [
    { id: "docker_desktop", required: true, reason: "Fornece o daemon e CLI 'docker' para listar e controlar containers." },
  ],
  obs: [
    { id: "obs_studio", required: true, reason: "Necessário no PC com Servidor WebSocket ativado (porta 4455)." },
  ],
  "obs-mixer": [
    { id: "obs_studio", required: true, reason: "Controla ganhos e mudo de fontes do OBS Studio via WebSocket." },
  ],
  "obs-scenes": [
    { id: "obs_studio", required: true, reason: "Troca cenas de programa no OBS Studio instalado localmente." },
  ],
  "obs-sources": [
    { id: "obs_studio", required: true, reason: "Alterna visibilidade das fontes na cena ativa do OBS Studio." },
  ],
  "obs-recording": [
    { id: "obs_studio", required: true, reason: "Controla gravação, pausa e transmissão no OBS Studio." },
  ],
  "obs-replay": [
    { id: "obs_studio", required: true, reason: "Aciona e salva o replay buffer configurado no OBS Studio." },
  ],
  "obs-transition": [
    { id: "obs_studio", required: true, reason: "Ajusta transição e duração no OBS Studio via WebSocket." },
  ],
  "obs-camera": [
    { id: "obs_studio", required: true, reason: "Inicia ou interrompe a Câmera Virtual do OBS Studio." },
  ],
  discord: [
    { id: "discord", required: true, reason: "Necessita do cliente Discord no Windows para canais, membros e mudo." },
  ],
  "discord-controls": [
    { id: "discord", required: true, reason: "Envia atalhos rápidos de silenciar e ensurdecer para o Discord." },
  ],
  steam: [
    { id: "steam", required: true, reason: "Integra status de jogos com o cliente Steam e Steam Web API." },
  ],
  "steam-playing": [
    { id: "steam", required: true, reason: "Detecta jogos instalados e partidas ativas direto dos arquivos locais da Steam." },
  ],
  "steam-activity": [
    { id: "steam", required: true, reason: "Integra alertas recentes com o cliente Steam e Steam Web API." },
  ],
  "steam-library": [
    { id: "steam", required: true, reason: "Lê sua biblioteca de jogos instalada pela Steam no PC." },
  ],
  "media-queue": [
    { id: "spotify", required: true, reason: "Exibe a fila e permite trocar faixas reproduzidas no Spotify." },
  ],
  "media-favorites": [
    { id: "spotify", required: true, reason: "Salva a música em reprodução diretamente na biblioteca do Spotify." },
  ],
  "plex-queue": [
    { id: "plex", required: true, reason: "Lê e controla a fila de reprodução de um player/servidor Plex." },
  ],
  "plex-playlists": [
    { id: "plex", required: true, reason: "Inicia playlists do Plex Media Server no player selecionado." },
  ],
  battery: [
    { id: "android_adb", required: false, reason: "Opcional para leitura via cabo USB com 'adb reverse' sem depender de Wi-Fi." },
  ],
};

/** Resolve a lista de dependências externas de um tipo de widget mesclando o catálogo estático ao status vivo do Windows.
 * @param widgetType Tipo oficial do widget no catálogo (entrada).
 * @param liveDeps Lista `snapshot.widgetDependencies` retornada pelo backend Rust (entrada opcional).
 * @returns Dependências ordenadas com status instalado/ausente, comando `winget` e URL oficial.
 */
export function resolveWidgetDependenciesForType(
  widgetType: string,
  liveDeps: ReadonlyArray<{
    id: string;
    name: string;
    wingetId: string;
    downloadUrl: string;
    postInstallNote: string;
    installed: boolean;
    status: string;
    lastErrorCode: string | null;
  }> = [],
): GadgetsResolvedWidgetDependency[] {
  const refs = GADGETS_WIDGET_DEPENDENCIES_BY_TYPE[widgetType];
  if (!refs || refs.length === 0) return [];
  const out: GadgetsResolvedWidgetDependency[] = [];
  // Mescla cada requisito declarado do widget com o resultado da sondagem mais recente no Windows.
  for (const ref of refs) {
    const live = liveDeps.find((d) => d.id === ref.id);
    const meta = live ?? GADGETS_DEPENDENCY_CATALOG[ref.id];
    if (!meta) continue;
    out.push({
      id: meta.id,
      name: meta.name,
      wingetId: meta.wingetId,
      downloadUrl: meta.downloadUrl,
      postInstallNote: meta.postInstallNote,
      installed: live ? Boolean(live.installed) : false,
      status: live?.status || "missing",
      lastErrorCode: live?.lastErrorCode ?? null,
      required: ref.required,
      reason: ref.reason || "",
    });
  }
  return out;
}
