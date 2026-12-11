/**
 * @file tokibi_c3_keychain.ino
 * @brief Firmware de bancada e protótipo portátil do **Chaveiro Tokibi** (ESP32-C3 Super Mini).
 *
 * Opera em modo bancada com USB CDC nativo a 115200 baud enviando eventos JSON em tempo real
 * para o simulador Web Serial (`previews/tokibi-esp32-c3-supermini/tokibi-esp32-c3-supermini-preview.html`) e acionando LEDs de status na
 * protoboard, mantendo estritamente livres e intocados os pinos SPI reservados para a futura
 * tela IPS 1,54" ST7789 240x240 (GPIO 2, 3, 4, 6, 7 e 10).
 *
 * Configuração obrigatória na Arduino IDE:
 * - Placa: `ESP32C3 Dev Module`
 * - USB CDC On Boot: `Enabled`
 * - Baud Rate: `115200`
 */

#include <Arduino.h>
#include <stdint.h>
#include <string.h>

// ============================================================================
// MAPEAMENTO DE PINOS — MODO BANCADA ATUAL VS. EXPANSÃO ST7789 RESERVADA
// ============================================================================

// Pinos reservados para o barramento SPI da futura tela ST7789 1,54" (240x240):
//   GPIO 2  -> TFT_DC   (Data / Command)
//   GPIO 3  -> TFT_RST  (Hardware Reset)
//   GPIO 4  -> TFT_SCK  (SPI Clock / SCL)
//   GPIO 6  -> TFT_MOSI (SPI Data / SDA)
//   GPIO 7  -> TFT_CS   (Chip Select)
//   GPIO 10 -> TFT_BLK  (Backlight PWM)
// NENHUM desses pinos é configurado ou acionado neste firmware de bancada.

/// Pino do push-button principal (botão BOOT integrado ou botão tátil externo ligado ao GND).
/// @warning GPIO 9 é pino de strapping: não o mantenha pressionado ao energizar/resetar a placa.
constexpr uint8_t PIN_BTN_MAIN = 9;

/// Pino do LED azul integrado na placa ESP32-C3 Super Mini (lógica invertida: LOW acende).
constexpr uint8_t PIN_LED_ONBOARD = 8;

/// Pino do LED externo Esmeralda na protoboard (resistor 220R..330R -> GND; ativo em HIGH).
constexpr uint8_t PIN_LED_EMERALD = 0;

/// Pino do LED externo Âmbar/Dourado na protoboard (resistor 220R..330R -> GND; ativo em HIGH).
constexpr uint8_t PIN_LED_AMBER = 1;

/// Pino do LED externo Safira/Azul na protoboard (resistor 220R..330R -> GND; ativo em HIGH / PWM).
constexpr uint8_t PIN_LED_SAPPHIRE = 5;

// ============================================================================
// CONSTANTES DE TEMPORIZAÇÃO E REGRAS DO MASCOTE
// ============================================================================

constexpr uint32_t SERIAL_BAUD_RATE = 115200UL;
constexpr uint32_t SERIAL_CDC_WAIT_MS = 1200UL;
constexpr uint32_t DEBOUNCE_MS = 35UL;
constexpr uint32_t DOUBLE_CLICK_WINDOW_MS = 320UL;
constexpr uint32_t LONG_PRESS_MS = 700UL;

constexpr uint32_t BOOT_DURATION_MS = 3840UL;       // 48 quadros @ 80 ms no preview_c3_boot
constexpr uint32_t FEED_DURATION_MS = 1800UL;       // 24 quadros @ 75 ms no preview_c3_action
constexpr uint32_t LEVEL_UP_DURATION_MS = 2600UL;   // Celebração Level Up
constexpr uint32_t IDLE_SLEEP_TIMEOUT_MS = 45000UL; // Entra em SLEEP após 45 s ocioso
constexpr uint32_t PHOTO_TIMEOUT_MS = 60000UL;      // Economia de energia após 60 s em Foto
constexpr uint32_t HEARTBEAT_INTERVAL_MS = 1000UL;  // Telemetria periódica para o simulador
constexpr uint32_t TX_PULSE_MS = 70UL;

constexpr uint16_t XP_PER_FEED = 25U;
constexpr uint16_t XP_MAX_PER_LEVEL = 100U;
constexpr uint8_t ENERGY_MAX_PIPS = 5U;
constexpr size_t RX_LINE_CAPACITY = 128U;

// ============================================================================
// ESTRUTURAS DE ESTADO, BOTÃO E TELEMETRIA
// ============================================================================

/// Estados da máquina de estados finitos do Chaveiro Tokibi sincronizados com os previews 240x240.
enum class MascotState : uint8_t {
  Boot = 0,         ///< Inicialização com revelação Bayer e card dourado (`preview_c3_boot`).
  Idle = 1,         ///< Vigília principal sob o arco de pedra (`preview_c3_idle`).
  FeedInteract = 2, ///< Reação ao clique curto: alimenta e ganha XP (`preview_c3_action`).
  PhotoMode = 3,    ///< Mostruário limpo sem barras ao clique duplo (`preview_c3_photo`).
  LevelUp = 4,      ///< Explosão de chama esmeralda ao atingir 100 XP (`preview_c3_action`).
  Sleep = 5         ///< Repouso noturno de baixo consumo (`preview_c3_sleep`).
};

/// Tipos de evento reconhecidos pelo detector de clique no GPIO 9.
enum class ButtonEvent : uint8_t {
  None = 0,
  ShortClick = 1,
  DoubleClick = 2,
  LongClick = 3
};

/// Estado instantâneo de saída dos LEDs de bancada para espelhamento fiel via JSON no navegador.
struct LedOutputs {
  bool onboard;  ///< True quando o LED azul integrado (GPIO 8, ativo LOW) está aceso.
  bool emerald;  ///< True quando o LED esmeralda (GPIO 0) está aceso.
  bool amber;    ///< True quando o LED âmbar/dourado (GPIO 1) está aceso.
  bool sapphire; ///< True quando o LED safira/azul (GPIO 5) está aceso ou em pulso PWM.
};

/// Estado completo do detector com debounce, janela de clique duplo e disparo único de clique longo.
struct ButtonTracker {
  bool rawPressed;          ///< Última leitura bruta invertida do pino (`LOW` => pressionado).
  bool stablePressed;       ///< Leitura estabilizada após `DEBOUNCE_MS`.
  uint32_t lastBounceMs;    ///< Instante `millis()` da última borda bruta observada.
  uint32_t pressStartMs;    ///< Instante `millis()` em que o aperto atual estabilizou.
  uint32_t firstReleaseMs;  ///< Instante `millis()` da soltura do 1º toque aguardando 2º clique.
  uint8_t pendingClicks;    ///< Quantidade de toques curtos acumulados dentro da janela dupla.
  bool longDispatched;      ///< Impede novo disparo ao soltar após já ter emitido `LongClick`.
};

/// Contexto operacional persistido em RAM durante a execução do Chaveiro Tokibi.
struct KeychainContext {
  MascotState state;         ///< Estado atual da máquina de estados.
  MascotState prevState;     ///< Estado imediatamente anterior (para auditoria de transição).
  uint32_t stateEnteredMs;   ///< Timestamp `millis()` de entrada no estado atual.
  uint32_t lastActivityMs;   ///< Timestamp `millis()` da última interação física ou remota.
  uint32_t lastHeartbeatMs;  ///< Timestamp `millis()` da última telemetria periódica enviada.
  uint32_t onboardPulseUntilMs; ///< Limite temporal para pulso visual do LED onboard no TX Serial.
  uint16_t level;            ///< Nível atual do mascote (`>= 1`).
  uint16_t xp;               ///< Experiência acumulada no nível corrente (`0..99`).
  uint8_t energy;            ///< Energia atual em cristais (`0..5`).
  uint32_t seq;              ///< Contador monotônico de pacotes JSON emitidos na serial.
  LedOutputs leds;           ///< Espelho booleano atual dos 4 LEDs monitorados.
};

static ButtonTracker g_btn = {false, false, 0UL, 0UL, 0UL, 0U, false};
static KeychainContext g_ctx = {
    MascotState::Boot,
    MascotState::Boot,
    0UL,
    0UL,
    0UL,
    0UL,
    1U,
    70U,
    4U,
    0UL,
    {false, false, false, false},
};

static char g_rxBuffer[RX_LINE_CAPACITY] = {0};
static size_t g_rxLength = 0U;

// ============================================================================
// FUNÇÕES AUXILIARES DE SERIALIZAÇÃO E CONTROLE DE HARDWARE
// ============================================================================

/// Converte o enum `MascotState` para o identificador canônico compartilhado com Mermaid e Web Serial.
/// @param[in] st Estado do mascote a serializar; deve pertencer aos valores fechados de `MascotState`.
/// @return Ponteiro para literal estático ASCII terminado em nulo; permanece válido por todo o processo.
const char* mascotStateToString(MascotState st) {
  switch (st) {
    case MascotState::Boot:
      return "BOOT";
    case MascotState::Idle:
      return "IDLE";
    case MascotState::FeedInteract:
      return "FEED_INTERACT";
    case MascotState::PhotoMode:
      return "PHOTO_MODE";
    case MascotState::LevelUp:
      return "LEVEL_UP";
    case MascotState::Sleep:
      return "SLEEP";
    default:
      return "IDLE";
  }
}

/// Atualiza os pinos físicos dos LEDs da protoboard e do LED onboard conforme o estado atual.
/// @param[in,out] ctx Contexto do chaveiro; lê estado/temporização e grava o espelho `ctx.leds`.
/// @param[in] nowMs Relógio monotônico atual em milissegundos (`millis()`).
void updateBenchLeds(KeychainContext& ctx, uint32_t nowMs) {
  const uint32_t elapsed = nowMs - ctx.stateEnteredMs;
  bool em = false;
  bool am = false;
  bool sa = false;
  uint8_t sapphirePwm = 0U;

  switch (ctx.state) {
    case MascotState::Boot: {
      // Alterna LEDs em sequência visual durante os 4 atos do boot (~3,84 s).
      const uint8_t step = static_cast<uint8_t>((elapsed / 180UL) % 3UL);
      em = (step == 0U) || (elapsed >= 2800UL);
      am = (step == 1U);
      sa = (step == 2U);
      sapphirePwm = sa ? 180U : 0U;
      break;
    }
    case MascotState::Idle: {
      em = true; // Esmeralda constante indica sistema pronto/vigília.
      am = false;
      sa = false;
      sapphirePwm = 0U;
      break;
    }
    case MascotState::FeedInteract: {
      // Pisca âmbar rápido combinado ao esmeralda aceso na reação ao alimento.
      em = true;
      am = ((elapsed / 110UL) % 2UL) == 0UL;
      sa = false;
      sapphirePwm = 0U;
      break;
    }
    case MascotState::PhotoMode: {
      em = ((elapsed / 900UL) % 2UL) == 0UL;
      am = false;
      sa = true;
      sapphirePwm = 210U;
      break;
    }
    case MascotState::LevelUp: {
      // Sequência celebratória alternando os três LEDs externos em alta cadência.
      const uint8_t phase = static_cast<uint8_t>((elapsed / 95UL) % 3UL);
      em = (phase == 0U) || (phase == 2U);
      am = (phase == 1U) || (phase == 2U);
      sa = (phase == 2U);
      sapphirePwm = sa ? 255U : 0U;
      break;
    }
    case MascotState::Sleep: {
      // Respiração suave por PWM no LED safira (~2,6 s por ciclo) mantendo consumo baixo.
      em = false;
      am = false;
      const uint32_t halfPeriod = 1300UL;
      const uint32_t pos = elapsed % (halfPeriod * 2UL);
      const uint32_t tri = (pos < halfPeriod) ? pos : ((halfPeriod * 2UL) - pos);
      sapphirePwm = static_cast<uint8_t>(4UL + ((tri * 92UL) / halfPeriod));
      sa = sapphirePwm > 16U;
      break;
    }
  }

  digitalWrite(PIN_LED_EMERALD, em ? HIGH : LOW);
  digitalWrite(PIN_LED_AMBER, am ? HIGH : LOW);
  if (ctx.state == MascotState::Sleep) {
    analogWrite(PIN_LED_SAPPHIRE, sapphirePwm);
  } else {
    analogWrite(PIN_LED_SAPPHIRE, sa ? 220 : 0);
  }

  // LED onboard do ESP32-C3 Super Mini (GPIO 8) é ativo em LOW e acende em pulsos curtos de TX ou toque.
  const bool onboardOn = (nowMs < ctx.onboardPulseUntilMs) || g_btn.stablePressed;
  digitalWrite(PIN_LED_ONBOARD, onboardOn ? LOW : HIGH);

  ctx.leds.onboard = onboardOn;
  ctx.leds.emerald = em;
  ctx.leds.amber = am;
  ctx.leds.sapphire = sa;
}

/// Emite um pacote NDJSON com o snapshot completo do chaveiro pela USB CDC Serial (115200 baud).
/// @param[in,out] ctx Contexto do chaveiro; incrementa `ctx.seq`, atualiza pulso TX e usa campos atuais.
/// @param[in] msgType Categoria da mensagem (`"boot"`, `"state"`, `"heartbeat"`, `"ack"` ou `"error"`).
/// @param[in] eventName Causa legível da emissão (`"short_click"`, `"boot_timeout"`, `"tick"`, etc.).
/// @param[in] nowMs Relógio atual em milissegundos (`millis()`).
void emitJsonState(
    KeychainContext& ctx,
    const char* msgType,
    const char* eventName,
    uint32_t nowMs) {
  ctx.seq++;
  ctx.onboardPulseUntilMs = nowMs + TX_PULSE_MS;
  updateBenchLeds(ctx, nowMs);

  // Montagem direta em buffer de pilha para evitar fragmentação de heap com `String`.
  char line[384];
  const int written = snprintf(
      line,
      sizeof(line),
      "{\"proto\":\"tokibi-c3.v1\",\"type\":\"%s\",\"state\":\"%s\",\"prev\":\"%s\","
      "\"event\":\"%s\",\"level\":%u,\"xp\":%u,\"xpMax\":%u,\"energy\":%u,"
      "\"uptimeMs\":%lu,\"btnPressed\":%s,"
      "\"leds\":{\"onboard\":%s,\"emerald\":%s,\"amber\":%s,\"sapphire\":%s},"
      "\"reservedSpi\":[2,3,4,6,7,10],\"seq\":%lu}",
      msgType,
      mascotStateToString(ctx.state),
      mascotStateToString(ctx.prevState),
      eventName,
      static_cast<unsigned>(ctx.level),
      static_cast<unsigned>(ctx.xp),
      static_cast<unsigned>(XP_MAX_PER_LEVEL),
      static_cast<unsigned>(ctx.energy),
      static_cast<unsigned long>(nowMs),
      g_btn.stablePressed ? "true" : "false",
      ctx.leds.onboard ? "true" : "false",
      ctx.leds.emerald ? "true" : "false",
      ctx.leds.amber ? "true" : "false",
      ctx.leds.sapphire ? "true" : "false",
      static_cast<unsigned long>(ctx.seq));

  if (written > 0 && static_cast<size_t>(written) < sizeof(line) && Serial) {
    Serial.println(line);
  }
}

/// Executa transição segura entre estados do mascote, atualizando marcas temporais, LEDs e JSON Serial.
/// @param[in,out] ctx Contexto do chaveiro modificado pela transição.
/// @param[in] nextState Novo estado alvo da máquina de estados.
/// @param[in] reason Rótulo do gatilho que originou a transição (clique, timeout ou comando remoto).
/// @param[in] nowMs Instante atual em milissegundos (`millis()`).
void transitionTo(
    KeychainContext& ctx,
    MascotState nextState,
    const char* reason,
    uint32_t nowMs) {
  ctx.prevState = ctx.state;
  ctx.state = nextState;
  ctx.stateEnteredMs = nowMs;
  ctx.lastHeartbeatMs = nowMs;
  updateBenchLeds(ctx, nowMs);
  emitJsonState(ctx, "state", reason, nowMs);
}

// ============================================================================
// DETECTOR DE CLIQUES (CURTO, DUPLO E LONGO) + MÁQUINA DE ESTADOS
// ============================================================================

/// Realiza amostragem não bloqueante do push-button no GPIO 9 com debounce e detecção de 3 gestos.
/// @param[in,out] btn Estado persistente do detector de botão atualizado a cada ciclo de `loop()`.
/// @param[in] nowMs Timestamp atual em milissegundos (`millis()`).
/// @return `ButtonEvent::ShortClick`, `DoubleClick`, `LongClick` quando fechado, ou `None`.
ButtonEvent pollMainButton(ButtonTracker& btn, uint32_t nowMs) {
  const bool reading = (digitalRead(PIN_BTN_MAIN) == LOW);
  if (reading != btn.rawPressed) {
    btn.rawPressed = reading;
    btn.lastBounceMs = nowMs;
  }

  if ((nowMs - btn.lastBounceMs) >= DEBOUNCE_MS && reading != btn.stablePressed) {
    btn.stablePressed = reading;
    if (btn.stablePressed) {
      btn.pressStartMs = nowMs;
      btn.longDispatched = false;
    } else {
      // Ao soltar: ignora se já disparou clique longo; senão acumula clique curto/duplo.
      if (!btn.longDispatched) {
        if (btn.pendingClicks == 0U) {
          btn.pendingClicks = 1U;
          btn.firstReleaseMs = nowMs;
        } else {
          btn.pendingClicks = 0U;
          return ButtonEvent::DoubleClick;
        }
      }
      btn.longDispatched = false;
    }
  }

  // Dispara clique longo assim que o botão completa `LONG_PRESS_MS` pressionado.
  if (btn.stablePressed && !btn.longDispatched && (nowMs - btn.pressStartMs) >= LONG_PRESS_MS) {
    btn.longDispatched = true;
    btn.pendingClicks = 0U;
    return ButtonEvent::LongClick;
  }

  // Fecha clique curto quando a janela de espera por segundo toque expira sem novo aperto.
  if (btn.pendingClicks == 1U && !btn.stablePressed && (nowMs - btn.firstReleaseMs) >= DOUBLE_CLICK_WINDOW_MS) {
    btn.pendingClicks = 0U;
    return ButtonEvent::ShortClick;
  }

  return ButtonEvent::None;
}

/// Processa um evento de botão (físico ou injetado via Serial) segundo as regras da máquina de estados.
/// @param[in,out] ctx Contexto do chaveiro; pode evoluir XP, nível, energia e estado atual.
/// @param[in] ev Evento de botão confirmado (`ShortClick`, `DoubleClick` ou `LongClick`).
/// @param[in] nowMs Relógio atual em milissegundos (`millis()`).
/// @param[in] fromRemote True quando originado de comando JSON do simulador Web Serial.
void handleButtonEvent(
    KeychainContext& ctx,
    ButtonEvent ev,
    uint32_t nowMs,
    bool fromRemote) {
  if (ev == ButtonEvent::None) {
    return;
  }
  ctx.lastActivityMs = nowMs;

  if (ctx.state == MascotState::Sleep) {
    // Qualquer gesto acordará o mascote retornando ao santuário `IDLE`.
    transitionTo(ctx, MascotState::Idle, fromRemote ? "remote_wake" : "wake", nowMs);
    return;
  }

  if (ev == ButtonEvent::LongClick) {
    transitionTo(ctx, MascotState::Sleep, fromRemote ? "remote_long" : "long_click", nowMs);
    return;
  }

  if (ev == ButtonEvent::DoubleClick) {
    if (ctx.state == MascotState::PhotoMode) {
      transitionTo(ctx, MascotState::Idle, fromRemote ? "remote_double" : "double_click", nowMs);
    } else {
      transitionTo(ctx, MascotState::PhotoMode, fromRemote ? "remote_double" : "double_click", nowMs);
    }
    return;
  }

  // Clique curto: em `PhotoMode` retorna ao `IDLE`; nos demais estados ativos alimenta e soma XP.
  if (ctx.state == MascotState::PhotoMode) {
    transitionTo(ctx, MascotState::Idle, fromRemote ? "remote_short" : "short_click", nowMs);
    return;
  }

  if (ctx.state == MascotState::Idle || ctx.state == MascotState::Boot || ctx.state == MascotState::FeedInteract) {
    ctx.xp = static_cast<uint16_t>(ctx.xp + XP_PER_FEED);
    if (ctx.energy < ENERGY_MAX_PIPS) {
      ctx.energy++;
    }
    transitionTo(ctx, MascotState::FeedInteract, fromRemote ? "remote_short" : "short_click", nowMs);
  }
}

/// Avalia transições automáticas dirigidas por tempo (`BOOT`, `FEED_INTERACT`, `LEVEL_UP` e timeouts).
/// @param[in,out] ctx Contexto do chaveiro atualizado caso alguma janela temporal expire.
/// @param[in] nowMs Relógio atual em milissegundos (`millis()`).
void updateStateTimeouts(KeychainContext& ctx, uint32_t nowMs) {
  const uint32_t inStateMs = nowMs - ctx.stateEnteredMs;

  switch (ctx.state) {
    case MascotState::Boot:
      if (inStateMs >= BOOT_DURATION_MS) {
        ctx.lastActivityMs = nowMs;
        transitionTo(ctx, MascotState::Idle, "boot_timeout", nowMs);
      }
      break;

    case MascotState::FeedInteract:
      if (inStateMs >= FEED_DURATION_MS) {
        if (ctx.xp >= XP_MAX_PER_LEVEL) {
          ctx.xp = static_cast<uint16_t>(ctx.xp - XP_MAX_PER_LEVEL);
          ctx.level++;
          transitionTo(ctx, MascotState::LevelUp, "xp_threshold", nowMs);
        } else {
          transitionTo(ctx, MascotState::Idle, "action_timeout", nowMs);
        }
      }
      break;

    case MascotState::LevelUp:
      if (inStateMs >= LEVEL_UP_DURATION_MS) {
        transitionTo(ctx, MascotState::Idle, "action_timeout", nowMs);
      }
      break;

    case MascotState::Idle:
      if ((nowMs - ctx.lastActivityMs) >= IDLE_SLEEP_TIMEOUT_MS) {
        transitionTo(ctx, MascotState::Sleep, "inactivity_timeout", nowMs);
      }
      break;

    case MascotState::PhotoMode:
      if ((nowMs - ctx.lastActivityMs) >= PHOTO_TIMEOUT_MS) {
        transitionTo(ctx, MascotState::Sleep, "photo_timeout", nowMs);
      }
      break;

    case MascotState::Sleep:
      break;
  }
}

/// Interpreta uma linha recebida do simulador Web Serial (`cmd`: `short_click`, `double_click`, `long_click`, `reboot`, `ping`).
/// @param[in] line Ponteiro para string ASCII terminada em nulo; emprestado apenas durante a chamada.
/// @param[in,out] ctx Contexto do chaveiro que recebe a intenção validada.
/// @param[in] nowMs Relógio atual em milissegundos (`millis()`).
void processSerialCommand(const char* line, KeychainContext& ctx, uint32_t nowMs) {
  if (line == nullptr || line[0] == '\0') {
    return;
  }
  if (strstr(line, "short_click") != nullptr || strcmp(line, "1") == 0) {
    handleButtonEvent(ctx, ButtonEvent::ShortClick, nowMs, true);
  } else if (strstr(line, "double_click") != nullptr || strcmp(line, "2") == 0) {
    handleButtonEvent(ctx, ButtonEvent::DoubleClick, nowMs, true);
  } else if (strstr(line, "long_click") != nullptr || strcmp(line, "3") == 0) {
    handleButtonEvent(ctx, ButtonEvent::LongClick, nowMs, true);
  } else if (strstr(line, "reboot") != nullptr) {
    transitionTo(ctx, MascotState::Boot, "remote_reboot", nowMs);
  } else if (strstr(line, "ping") != nullptr) {
    emitJsonState(ctx, "ack", "ping", nowMs);
  } else {
    emitJsonState(ctx, "error", "unknown_cmd", nowMs);
  }
}

/// Lê bytes pendentes da USB CDC Serial acumulando comandos por quebra de linha sem bloquear o loop.
/// @param[in,out] ctx Contexto do chaveiro passado para o despachante ao completar uma linha.
/// @param[in] nowMs Relógio atual em milissegundos (`millis()`).
void pollSerialRx(KeychainContext& ctx, uint32_t nowMs) {
  // Drena apenas bytes já disponíveis no buffer RX USB CDC, descartando linhas acima da capacidade.
  while (Serial.available() > 0) {
    const int ch = Serial.read();
    if (ch < 0) {
      break;
    }
    if (ch == '\r') {
      continue;
    }
    if (ch == '\n') {
      g_rxBuffer[g_rxLength] = '\0';
      processSerialCommand(g_rxBuffer, ctx, nowMs);
      g_rxLength = 0U;
    } else if (g_rxLength + 1U < RX_LINE_CAPACITY) {
      g_rxBuffer[g_rxLength++] = static_cast<char>(ch);
    } else {
      // Estouro de linha protegida: descarta pacote inválido até o próximo '\n'.
      g_rxLength = 0U;
    }
  }
}

// ============================================================================
// CICLO DE VIDA ARDUINO (`setup` / `loop`)
// ============================================================================

/// Inicializa pinos de bancada (preservando GPIOs SPI reservados), abre USB CDC a 115200 e inicia em `BOOT`.
void setup() {
  pinMode(PIN_BTN_MAIN, INPUT_PULLUP);
  pinMode(PIN_LED_ONBOARD, OUTPUT);
  pinMode(PIN_LED_EMERALD, OUTPUT);
  pinMode(PIN_LED_AMBER, OUTPUT);
  pinMode(PIN_LED_SAPPHIRE, OUTPUT);

  // Garante estado inicial seguro nos LEDs antes da enumeração USB CDC.
  digitalWrite(PIN_LED_ONBOARD, HIGH);
  digitalWrite(PIN_LED_EMERALD, LOW);
  digitalWrite(PIN_LED_AMBER, LOW);
  analogWrite(PIN_LED_SAPPHIRE, 0);

  Serial.begin(SERIAL_BAUD_RATE);
  const uint32_t waitStartMs = millis();
  // Aguarda brevemente a abertura da porta CDC no host sem travar funcionamento autônomo em bateria.
  while (!Serial && (millis() - waitStartMs) < SERIAL_CDC_WAIT_MS) {
    delay(10);
  }

  const uint32_t nowMs = millis();
  g_ctx.state = MascotState::Boot;
  g_ctx.prevState = MascotState::Boot;
  g_ctx.stateEnteredMs = nowMs;
  g_ctx.lastActivityMs = nowMs;
  g_ctx.lastHeartbeatMs = nowMs;
  updateBenchLeds(g_ctx, nowMs);
  emitJsonState(g_ctx, "boot", "power_on", nowMs);
}

/// Loop principal não bloqueante: lê botão no GPIO 9, processa RX Serial, atualiza timeouts, LEDs e heartbeat.
void loop() {
  const uint32_t nowMs = millis();

  const ButtonEvent btnEv = pollMainButton(g_btn, nowMs);
  if (btnEv != ButtonEvent::None) {
    handleButtonEvent(g_ctx, btnEv, nowMs, false);
  }

  pollSerialRx(g_ctx, nowMs);
  updateStateTimeouts(g_ctx, nowMs);
  updateBenchLeds(g_ctx, nowMs);

  if ((nowMs - g_ctx.lastHeartbeatMs) >= HEARTBEAT_INTERVAL_MS) {
    g_ctx.lastHeartbeatMs = nowMs;
    emitJsonState(g_ctx, "heartbeat", "tick", nowMs);
  }

  delay(8);
}
