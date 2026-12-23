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
          { "value": "gemini", "label": "Gemini CLI" }
        ]
      },
      {
        "key": "weather",
        "label": "Clima atual",
        "type": "bool",
        "default": true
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
        "label": "Fuso horário (nome IANA, vazio = horário local)",
        "type": "text",
        "default": "",
        "hint": "Ex.: America/Sao_Paulo, Europe/London, Asia/Tokyo"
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
        "label": "Fusos horários (nomes IANA, um por linha; 'Nome=Zona' para renomear)",
        "type": "lines",
        "default": [
          "Tallinn=Europe/Tallinn",
          "Istanbul=Europe/Istanbul",
          "London=Europe/London",
          "New York=America/New_York",
          "Tokyo=Asia/Tokyo"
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
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "desc": "Próximos eventos dos seus calendários configurados nas preferências locais do Hub; em tamanho pequeno mostra o próximo evento.",
    "w": 4,
    "h": 4,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Agenda"
      },
      {
        "key": "days",
        "label": "Dias à frente",
        "type": "number",
        "default": 7
      },
      {
        "key": "calendars",
        "label": "Apenas estes calendários (nomes, separados por vírgula; vazio = todos)",
        "type": "text",
        "default": ""
      },
      {
        "key": "location",
        "label": "Mostrar o local",
        "type": "bool",
        "default": true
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
        "label": "Data e hora alvo (AAAA-MM-DD HH:MM)",
        "type": "text",
        "default": "2027-01-01 00:00",
        "hint": "Formato: 2027-01-01 00:00"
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
        "type": "text",
        "default": "",
        "hint": "Até 32 etapas. Comece com foco. Ex.: 25 focus, 5 break, 25 focus, 15 long"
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
        "label": "Predefinições em minutos (uma por linha)",
        "type": "lines",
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
    "desc": "Barras de uso de RAM, VRAM e disco, tempo de atividade.",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": []
  },
  {
    "type": "gpu",
    "cat": "Computador",
    "name": "Detalhes da GPU",
    "desc": "Placa de vídeo principal: carga, histórico, VRAM dedicada e memória compartilhada.",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": []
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
    "desc": "Aplicativos mais pesados; toque em um para encerrar uma instância ou todas.",
    "w": 12,
    "h": 6,
    "minW": 4,
    "minH": 3,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "allowKill",
        "label": "Permitir encerrar processos pelo telefone",
        "type": "bool",
        "default": true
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
        "hint": "Exibe o jogo ativo na Steam com capa e cronômetro enquanto nenhuma mídia SMTC estiver ativa."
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
    "options": []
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
    "desc": "Controla o cursor do PC, toque para clicar, segure para arrastar, barra de rolagem lateral e dois dedos para clique direito.",
    "w": 6,
    "h": 6,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "control",
        "label": "Permitir controlar o mouse pelo telefone",
        "type": "bool",
        "default": false
      },
      {
        "key": "sensitivity",
        "label": "Sensibilidade do ponteiro",
        "type": "number",
        "default": 1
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
        "default": 350
      },
      {
        "key": "scrollSpeed",
        "label": "Velocidade de rolagem",
        "type": "number",
        "default": 1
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
        "default": 36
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
    "desc": "Containers Docker ou Podman com seu estado, CPU e memória; toque em um para iniciar, parar ou reiniciar (se permitido).",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
        "label": "Permitir iniciar / parar / reiniciar pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "discord",
    "cat": "Computador",
    "name": "Discord",
    "desc": "O canal de voz ou chamada em que você está, com quem está lá, silenciar / ensurdecer / sair, uma lista de canais de voz para entrar e notificações recentes (precisa do aplicativo do Discord no PC).",
    "w": 4,
    "h": 5,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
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
    "name": "Amigos do Steam",
    "desc": "Avatares dos amigos, estado online, último acesso e jogo atual (requer chave Steam Web API configurada no cofre do Tokibi).",
    "w": 6,
    "h": 5,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "offline",
        "label": "Mostrar amigos offline",
        "type": "bool",
        "default": false
      },
      {
        "key": "sort",
        "label": "Ordenar lista por",
        "type": "select",
        "default": "ingame",
        "choices": [
          { "value": "ingame", "label": "Em jogo primeiro" },
          { "value": "status", "label": "Status (online / ausente)" },
          { "value": "name", "label": "Ordem alfabética" }
        ]
      },
      {
        "key": "showCover",
        "label": "Mostrar capa do jogo atual",
        "type": "bool",
        "default": true
      },
      {
        "key": "showStatusChip",
        "label": "Mostrar resumo de online no topo",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "steam-activity",
    "cat": "Computador",
    "name": "Atividade de amigos do Steam",
    "desc": "Alertas recentes de quando os amigos ficam online, começam a jogar ou ficam offline. Mensagens de chat do Steam não estão disponíveis pela Web API pública.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "events",
        "label": "Eventos exibidos no feed",
        "type": "select",
        "default": "all",
        "choices": [
          { "value": "all", "label": "Todos (jogos + presença)" },
          { "value": "games", "label": "Apenas início/fim de jogos" },
          { "value": "presence", "label": "Apenas online / offline" }
        ]
      },
      {
        "key": "showTimestamps",
        "label": "Mostrar tempo decorrido",
        "type": "bool",
        "default": true
      },
      {
        "key": "compact",
        "label": "Modo compacto",
        "type": "bool",
        "default": false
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
          { "value": "launcher", "label": "Mostrar últimos 3 jogos para abrir" },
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
    "desc": "Seus jogos instalados na Steam: favoritos primeiro, depois os mais recentes, com capas e progresso de atualização local.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "favorites",
        "label": "Jogos favoritos (mostrados primeiro, na ordem em que você marcar)",
        "type": "steam-games",
        "default": []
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
        "default": 8
      },
      {
        "key": "allowLaunch",
        "label": "Deixar o celular iniciar jogos (desligado: a biblioteca só é mostrada)",
        "type": "bool",
        "default": false
      },
      {
        "key": "confirm",
        "label": "Perguntar antes de iniciar (tocar duas vezes no jogo)",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "apps",
    "cat": "Computador",
    "name": "Todos os aplicativos",
    "desc": "Todo aplicativo instalado no computador (macOS), com busca; toque em um para abri-lo ou trazê-lo para frente.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Apps"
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
        "label": "Aplicativos mostrados primeiro (nomes, separados por vírgula), ex.: Safari, Terminal",
        "type": "text",
        "default": ""
      }
    ]
  },
  {
    "type": "obs",
    "cat": "Computador",
    "name": "OBS Studio",
    "desc": "Estado de transmissão e gravação com cronômetros, a cena atual e botões de cena; inicie / pare e troque de cena pelo telefone (se permitido).",
    "w": 4,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "scenes",
        "label": "Mostrar os botões de cena",
        "type": "bool",
        "default": true
      },
      {
        "key": "control",
        "label": "Permitir gravar, transmitir e trocar de cena pelo telefone",
        "type": "bool",
        "default": true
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
    "desc": "Toque no microfone e fale: o reconhecimento de voz do telefone transforma em texto e digita no aplicativo em primeiro plano no PC.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "control",
        "label": "Digitar o texto no computador",
        "type": "bool",
        "default": false
      },
      {
        "key": "enter",
        "label": "Pressionar Enter após o texto",
        "type": "bool",
        "default": false
      },
      {
        "key": "language",
        "label": "Idioma (ex.: pt-BR; vazio = o do telefone)",
        "type": "text",
        "default": ""
      },
      {
        "key": "offline",
        "label": "Reconhecer apenas no telefone (Android 12+, com o idioma offline dele)",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "command",
    "cat": "Computador",
    "name": "Comando",
    "desc": "Executa um comando pré-cadastrado no PC a cada N segundos (PowerShell no Windows) com allowlist rígida no backend Rust.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "Command"
      },
      {
        "key": "command",
        "label": "Comando (executado no computador)",
        "type": "textarea",
        "default": "Get-Date -Format HH:mm:ss"
      },
      {
        "key": "commandUnix",
        "label": "Comando no Linux / macOS (vazio = o mesmo)",
        "type": "textarea",
        "default": ""
      },
      {
        "key": "interval",
        "label": "A cada (segundos)",
        "type": "number",
        "default": 30
      }
    ]
  },
  {
    "type": "html",
    "cat": "Web & Dados",
    "name": "HTML personalizado",
    "desc": "Seu próprio HTML, CSS e JavaScript em sandbox isolado, alimentado com dados locais do PC via window.tokibi (zero acesso direto a disco/IPC).",
    "w": 3,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Ideal Android 12×6",
    "options": [
      {
        "key": "html",
        "label": "HTML (com <style> e <script>; Tokibi.on('state', fn) recebe os dados)",
        "type": "textarea",
        "default": "<style>\n  body { display: grid; place-items: center; }\n  .v { font-size: 34vh; font-weight: 700; color: #2dd4bf; text-align: center; }\n  .l { font-size: 9vh; color: #8a94a3; letter-spacing: .1em; text-align: center; }\n</style>\n<div><div class=\"v\" id=\"v\">–</div><div class=\"l\">CPU</div></div>\n<script>\n  // tokibi.on('state' | 'push' | 'weather' | 'work' | 'quotas', fn); tokibi.run('shortcut-id'); tokibi.goto('page')\n  tokibi.on('state', (s) => { v.textContent = s.pc && s.pc.cpu != null ? Math.round(s.pc.cpu) + '%' : '–'; });\n</script>"
      },
      {
        "key": "transparent",
        "label": "Sem fundo do cartão",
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
    "options": []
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
    "options": []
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
        "default": "Write something here…"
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
        "label": "Suas próprias frases, uma por linha ('texto — autor'); vazio = usar as padrão",
        "type": "lines",
        "default": []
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
        "default": "Heading"
      }
    ]
  },
  {
    "type": "battery",
    "cat": "Pessoal",
    "name": "Bateria do telefone",
    "desc": "Carga, estado e temperatura da bateria do celular com o Companion Android.",
    "w": 2,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 2 · Telemetria & Deck Windows",
    "status": "Novo Adaptador Windows",
    "source": "Módulo Windows (`WMI`/`PDH`/`WASAPI`/`DDC-CI`/HID)",
    "espFit": "Compacto OK",
    "options": []
  },
  {
    "type": "pcswitch",
    "cat": "Pessoal",
    "name": "Computadores",
    "desc": "Os computadores com os quais este telefone está pareado via Wi-Fi; toque em um para trocar para ele.",
    "w": 4,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = nenhum)",
        "type": "text",
        "default": "Computers"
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
    "desc": "Luzes, interruptores, sensores, fechaduras e cenas do Home Assistant pareado nas configurações locais; toque para alternar.",
    "w": 6,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = nenhum)",
        "type": "text",
        "default": "Home"
      },
      {
        "key": "items",
        "label": "Entidades",
        "type": "ha-items",
        "default": []
      },
      {
        "key": "control",
        "label": "Permitir trocar pelo telefone (padrão para entidades que não definem o próprio)",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "push",
    "cat": "Web & Dados",
    "name": "Valor enviado",
    "desc": "Exibe dados enviados ao Hub local via POST /api/push/<chave> em 127.0.0.1 ou LAN TLS pareada.",
    "w": 3,
    "h": 2,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "key",
        "label": "Chave (POST /api/push/<key>)",
        "type": "text",
        "default": "my-value"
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
    "desc": "As últimas mensagens enviadas com POST /api/notify.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": []
  },
  {
    "type": "feeds",
    "cat": "Web & Dados",
    "name": "Feeds de notícias",
    "desc": "Manchetes dos seus feeds RSS e Atom (configurados no Hub). Com \"Abrir artigos no PC\" ativado, abre no navegador padrão.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título (vazio = nenhum)",
        "type": "text",
        "default": "News"
      },
      {
        "key": "category",
        "label": "Apenas esta categoria (sua categoria em Configurações; vazio = todas)",
        "type": "text",
        "default": ""
      },
      {
        "key": "feed",
        "label": "Apenas este feed (seu nome em Configurações; vazio = todos os feeds)",
        "type": "text",
        "default": ""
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
        "label": "Abrir artigos no PC ao tocar (abre o navegador do PC)",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "hackernews",
    "cat": "Web & Dados",
    "name": "Hacker News",
    "desc": "Principais notícias, atualizadas a cada 15 minutos.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": []
  },
  {
    "type": "exchange",
    "cat": "Web & Dados",
    "name": "Taxas de câmbio",
    "desc": "Taxas de referência do BCE com a variação diária e uma tendência de 30 dias.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "base",
        "label": "Moeda base",
        "type": "text",
        "default": "EUR"
      },
      {
        "key": "symbols",
        "label": "Moedas (uma por linha)",
        "type": "lines",
        "default": [
          "TRY",
          "USD",
          "GBP"
        ]
      }
    ]
  },
  {
    "type": "crypto",
    "cat": "Web & Dados",
    "name": "Preços de cripto",
    "desc": "Preços com a variação de 24 horas e uma tendência de 7 dias (CoinGecko).",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "coins",
        "label": "Moedas (ids do CoinGecko, uma por linha)",
        "type": "lines",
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
        "default": "usd"
      }
    ]
  },
  {
    "type": "photos",
    "cat": "Pessoal",
    "name": "Porta-retrato",
    "desc": "Apresentação de fotos de uma pasta local autorizada no PC (ou pasta sincronizada configurada no Hub).",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "interval",
        "label": "Próxima foto a cada (segundos)",
        "type": "number",
        "default": 30
      },
      {
        "key": "fit",
        "label": "Ajustar",
        "type": "select",
        "default": "cover"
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
    "desc": "Uma imagem ou captura de webcam a partir de uma URL, atualizada opcionalmente.",
    "w": 4,
    "h": 3,
    "minW": 1,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "url",
        "label": "Endereço da imagem (https://…)",
        "type": "text",
        "default": ""
      },
      {
        "key": "minutes",
        "label": "Recarregar a cada (minutos, 0 = nunca)",
        "type": "number",
        "default": 0
      },
      {
        "key": "fit",
        "label": "Ajustar",
        "type": "select",
        "default": "cover"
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
    "desc": "Imagem ao vivo de câmera IP (RTSP) em taxa configurável; o fluxo é puxado apenas pelo backend Rust e URL/credenciais ficam no cofre Windows.",
    "w": 4,
    "h": 3,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "camera",
        "label": "Câmera",
        "type": "camera",
        "default": ""
      },
      {
        "key": "fit",
        "label": "Ajustar",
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
    "desc": "Acende enquanto o microfone ou a câmera está em uso (Windows, Linux, macOS), o OBS grava ou transmite, ou um valor enviado está ativo.",
    "w": 3,
    "h": 2,
    "minW": 2,
    "minH": 1,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "source",
        "label": "Acender por",
        "type": "select",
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
    "desc": "A hora por extenso, arredondada para os cinco minutos mais próximos: \"dez e quinze\".",
    "w": 6,
    "h": 3,
    "minW": 3,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "roundFive",
        "label": "Arredondar para múltiplos de 5 minutos",
        "type": "bool",
        "default": false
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
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": "A seguir"
      },
      {
        "key": "calendars",
        "label": "Filtrar calendários (separados por vírgula; vazio = todos)",
        "type": "text",
        "default": ""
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
        "label": "Aplicativo (vazio = todos)",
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
        "label": "Aplicativo (vazio = o que está tocando)",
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
        "label": "Dispositivo (vazio = automático)",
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
        "label": "Dispositivo (vazio = automático)",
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
        "label": "Dispositivo (vazio = automático)",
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
        "label": "Dispositivo (vazio = automático)",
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
        "label": "Rótulos de dispositivo (nome = rótulo, um por linha)",
        "type": "textarea",
        "default": ""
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
        "label": "Rótulos de dispositivo (nome = rótulo, um por linha)",
        "type": "textarea",
        "default": ""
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
        "label": "Dispositivo (vazio = automático)",
        "type": "control-target",
        "default": ""
      }
    ]
  },
  {
    "type": "audio-profiles",
    "cat": "Control Deck",
    "name": "Perfis de áudio",
    "desc": "Aplica perfis prontos de volume e microfone: Equilibrado, Chamadas, Música e Noturno.",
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
        "label": "Player fixado (vazio = seleção de Fontes de mídia)",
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
        "label": "Player fixado (vazio = seleção de Fontes de mídia)",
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
        "label": "Player fixado (vazio = seleção de Fontes de mídia)",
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
        "label": "Player fixado (vazio = seleção de Fontes de mídia)",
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
        "label": "Dispositivo (vazio = automático)",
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
    "desc": "Bloqueia o computador ou desliga suas telas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
    "desc": "Segure para confirmar suspender, reiniciar ou desligar; requer ativação no computador.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
    "desc": "Ouça o áudio do computador no telefone; requer ativação no computador.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
    "desc": "Digite trechos armazenados no computador sem expor o conteúdo ao telefone.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
        "label": "IDs de controle (vazio = todos os controles correspondentes)",
        "type": "lines",
        "default": []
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
    "desc": "Aplica um brilho pronto em todas as telas compatíveis: Noite, Leitura, Trabalho ou Claro.",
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
        "label": "Perfis, um por linha",
        "type": "lines",
        "default": ["Foco | 25 | 5 | 4 | 15", "Estudo | 50 | 10 | 3 | 20", "Leitura | 15 | 3"],
        "hint": "Nome | min de foco | min de pausa | sessões até a pausa longa | min de pausa longa. Deixe os campos finais vazios para usar os padrões."
      }
    ]
  },
  {
    "type": "meeting-controls",
    "cat": "Control Deck",
    "name": "Controles de reunião",
    "desc": "Atalhos atribuídos de microfone, câmera e compartilhamento.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "discord-controls",
    "cat": "Control Deck",
    "name": "Controles do Discord",
    "desc": "Atalhos atribuídos para silenciar e ensurdecer no Discord.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "meeting-profile",
    "cat": "Control Deck",
    "name": "Perfis de reunião",
    "desc": "Aplica rotinas de reunião configuradas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "task-runner",
    "cat": "Control Deck",
    "name": "Build e testes",
    "desc": "Roda os testes e builds do projeto Tokibi. Funciona quando o aplicativo é aberto pela pasta do código.",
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
    "desc": "Controles de serviços configurados, sujeitos às permissões do sistema.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
    "type": "workflow-runner",
    "cat": "Control Deck",
    "name": "Workflows do GitHub",
    "desc": "Inicia workflows do GitHub Actions configurados.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "script-pad",
    "cat": "Control Deck",
    "name": "Pad de scripts",
    "desc": "Executa scripts e tarefas definidos no computador.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Opt-in Segurança",
    "status": "Requer Opt-in & Allowlist",
    "source": "Fronteira IPC estrita + Cofre Windows (`desktop-security`)",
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
        "label": "IDs de controle (vazio = todos os controles correspondentes)",
        "type": "lines",
        "default": []
      }
    ]
  },
  {
    "type": "soundboard",
    "cat": "Control Deck",
    "name": "Mesa de efeitos sonoros",
    "desc": "Toca seis efeitos prontos na saída de som padrão do PC.",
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
    "type": "radio",
    "cat": "Control Deck",
    "name": "Rádio na internet",
    "desc": "Reproduz streams de rádio configurados no computador.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "view",
        "label": "Visualização",
        "type": "select",
        "default": "grid"
      },
      {
        "key": "ids",
        "label": "IDs de controle (vazio = todos os controles correspondentes)",
        "type": "lines",
        "default": []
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
    "desc": "Controles de mixer virtual configurados.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "midi-pad",
    "cat": "Control Deck",
    "name": "Pad MIDI",
    "desc": "Envia mensagens MIDI configuradas para uma saída MIDI.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "osc-pad",
    "cat": "Control Deck",
    "name": "Pad OSC",
    "desc": "Envia mensagens OSC configuradas.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "meeting-status",
    "cat": "Control Deck",
    "name": "Status da reunião",
    "desc": "Indicadores ao vivo de microfone, câmera e gravação.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "desc": "Controles de volume e mudo de entrada.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-scenes",
    "cat": "Control Deck",
    "name": "Cenas do OBS",
    "desc": "Troca a cena do programa.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-sources",
    "cat": "Control Deck",
    "name": "Fontes do OBS",
    "desc": "Mostra ou oculta fontes na cena atual.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-recording",
    "cat": "Control Deck",
    "name": "Gravação e transmissão do OBS",
    "desc": "Controles de gravação, pausa e transmissão com tempo decorrido.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-replay",
    "cat": "Control Deck",
    "name": "Replay buffer do OBS",
    "desc": "Inicia, para e salva o buffer de replay.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-transition",
    "cat": "Control Deck",
    "name": "Transição do OBS",
    "desc": "Selecione a transição e a duração.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "obs-camera",
    "cat": "Control Deck",
    "name": "Câmera virtual do OBS",
    "desc": "Inicia ou para a câmera virtual.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "control",
        "label": "Permitir controlar o OBS pelo telefone",
        "type": "bool",
        "default": false
      }
    ]
  },
  {
    "type": "media-queue",
    "cat": "Control Deck",
    "name": "Fila do Spotify",
    "desc": "O que está tocando e o que vem a seguir no Spotify, com capas; toque em uma faixa para tocá-la. Requer conexão.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
    "espFit": "Compacto OK",
    "options": [
      {
        "key": "title",
        "label": "Título",
        "type": "text",
        "default": ""
      },
      {
        "key": "covers",
        "label": "Mostrar capas (o telefone as carrega do servidor de imagens do Spotify)",
        "type": "bool",
        "default": true
      }
    ]
  },
  {
    "type": "plex-queue",
    "cat": "Control Deck",
    "name": "Fila do Plex",
    "desc": "Faixa atual e próximas músicas em um player Plex pareado; toque em uma faixa para reproduzir.",
    "w": 6,
    "h": 4,
    "minW": 4,
    "minH": 4,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "plex-playlists",
    "cat": "Control Deck",
    "name": "Playlists do Plex",
    "desc": "Inicia playlists configuradas do Plex no player selecionado.",
    "w": 6,
    "h": 4,
    "minW": 3,
    "minH": 3,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
        "label": "Plex playlists (none ticked = all)",
        "type": "plex-playlists",
        "default": []
      }
    ]
  },
  {
    "type": "media-favorites",
    "cat": "Control Deck",
    "name": "Favoritos do Spotify",
    "desc": "Salva o item atual na sua biblioteca do Spotify.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
    "type": "meeting-timer",
    "cat": "Control Deck",
    "name": "Timer de reunião",
    "desc": "Cronômetro de reunião persistente com indicação de horas extras.",
    "w": 6,
    "h": 4,
    "minW": 2,
    "minH": 2,
    "wave": "Onda 3 · Integração Externa",
    "status": "Novo Adaptador / API",
    "source": "Conector dedicado pareado (OBS/HA/RTSP/Steam/Webhooks)",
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
        "label": "Horas extras após (minutos)",
        "type": "number",
        "default": 30
      },
      {
        "key": "timerId",
        "label": "ID do timer (compartilhado entre widgets)",
        "type": "text",
        "default": "default"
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
    "desc": "Widgets de comando, sessões e GitHub.",
    "wave": "Onda 2/3 · Avaliar integrações",
    "widgets": [
      {
        "type": "command",
        "title": "Comando",
        "sub": "Docker containers",
        "x": 0,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {
          "title": "Docker containers",
          "command": "(docker ps -q 2>$null | Measure-Object).Count",
          "interval": 30,
          "commandUnix": "docker ps -q 2>/dev/null | wc -l | tr -d ' '"
        }
      },
      {
        "type": "command",
        "title": "Comando",
        "sub": "Free disk space",
        "x": 4,
        "y": 0,
        "w": 4,
        "h": 2,
        "options": {
          "title": "Free disk space",
          "command": "'{0:N0} GB' -f ((Get-PSDrive C).Free / 1GB)",
          "interval": 120,
          "commandUnix": "df -h / | awk 'NR==2{print $4}'"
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
    "desc": "Painel de transmissão com controles configuráveis.",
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
        "type": "task-runner",
        "title": "Build e testes",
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
    postInstallNote: "Após instalar, execute 'gh auth login' uma vez no terminal para conectar sua conta GitHub.",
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
