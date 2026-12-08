# Dispositivos Suportados (`docs/devices.md`)

> Referência traduzida do `agents-deck` (`docs/devices.md`). As capturas abaixo são geradas pelo renderizador de host (`firmware/panel-core/tools/render_overview.py`) sobre os dados sintéticos de `fixtures/state.json`.

O deck roda no computador e em telas físicas sobre a mesa com **ESP32-S3**. Cada placa recebe o firmware uma vez por USB ("flashing") e passa a operar como um mini mission-control dedicado.

## Tabela Comparativa de Hardware

| Prévia | Placa | Tela | Layout inicial | Touch | Wi-Fi | Bluetooth | *Needs you* | Pasta original |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| <img src="images/devices/round-28-home.png" width="90" alt=""> | [Waveshare ESP32-S3-Touch-LCD-2.8C](#waveshare-esp32-s3-touch-lcd-28c-redonda-28) | 2,8″ redonda, `480×480` | Anel giratório (9 por volta) | Sim, multi-toque | Sim | Sim | Ainda não | `waveshare-touch-lcd-28c` |
| <img src="images/devices/round-21-home.png" width="90" alt=""> | [Waveshare ESP32-S3-Touch-LCD-2.1](#waveshare-esp32-s3-touch-lcd-21-redonda-21) | 2,1″ redonda, `480×480` | Anel giratório (7 por volta) | Sim | Sim | Sim | Ainda não | `waveshare-touch-lcd-21` |
| <img src="images/devices/lcd4-home.png" width="90" alt=""> | [Waveshare ESP32-S3-Touch-LCD-4](#waveshare-esp32-s3-touch-lcd-4-quadrada-4) | 4″ quadrada, `480×480` | Grade `4×4` idêntica ao painel de mesa | Sim | Sim | Sim | Sim | `waveshare-touch-lcd-4` |
| <img src="images/devices/amoled18-home.png" width="74" alt=""> | [Waveshare ESP32-S3-Touch-AMOLED-1.8](#waveshare-esp32-s3-touch-amoled-18) | 1,8″ AMOLED, `368×448` | Lista rolável `2×2` | Sim | Sim | Sim | Sim | `waveshare-touch-amoled-18` |
| <img src="images/devices/t4s3-home.png" width="68" alt=""> | [LilyGO T4-S3](#lilygo-t4-s3-241-amoled) | 2,41″ AMOLED, `450×600` | Lista rolável `2×3` | Sim | Sim | Sim | Sim | `lilygo-t4-s3` |
| <img src="images/devices/lcd147-running.png" width="110" alt=""> | [Waveshare ESP32-S3-LCD-1.47B](#waveshare-esp32-s3-lcd-147b-strip) | 1,47″ barra, `320×172` | 1 agente em destaque + mini-board | Não (1 botão BOOT) | Não (só USB) | Não | Sim (segurar BOOT) | `waveshare-lcd-147` |
| <img src="images/panel-board-v4.png" width="90" alt=""> | [Painel de Mesa (`720×720`)](#painel-de-mesa-4-720720) | 4″ quadrada, `720×720` | Deck completo (app Flutter em CM4) | Sim | Sim | Não | Sim | `clients/flutter/agents_ui` |

## O que todas as placas têm em comum

- **Um único deck sincronizado:** todas mostram os mesmos agentes, critters, chapéus e cores do painel web/desktop. Laranja significa que um agente precisa de você; um agente concluído não visto fica "faminto" (*hungry*).
- **Plugou no USB, funciona:** confirme a porta USB uma vez e qualquer placa conectada nela recebe aprovação imediata com escopo `act` (pode responder prompts, focar terminal e interromper). Encerrar um agente exige escopo `admin` concedido manualmente.
- **Wi-Fi ao desconectar o cabo:** configure a rede uma vez; ao conectar a placa via USB ela recebe seu certificado cliente e credenciais Wi-Fi. Depois, basta ligá-la em qualquer carregador USB para se conectar por **TLS 1.3**.
- **Tela *Needs you*:** uma tela dedicada somente aos agentes em trabalho, pedindo resposta ou ainda não visualizados, respeitando os mesmos slots definidos pelo serviço central.
- **Bluetooth LE (opcional nas builds `idf5`):** pareamento com código de 6 dígitos exibido na própria tela da placa (exige confirmação no computador; nunca é aprovada automaticamente ao avistar).
- **Atualizações seguras e revogação:** atualizações nunca são automáticas; no Wi-Fi, se a nova versão não conseguir reconectar ao deck, a placa faz rollback automático para o firmware anterior.
- **Proteção de tela (AMOLED e LCD):** o brilho reduz automaticamente quando todos os agentes estão ociosos e não há toque recente.

> **Nota sobre builds:** cada placa com touch possui um projeto legado (`arduino-esp32 2.0.17`, apenas USB) e um projeto **`idf5/`** (`arduino-esp32 3.x / ESP-IDF 5`), necessário para **TLS 1.3** no Wi-Fi e **BLE**.

---

## Waveshare ESP32-S3-Touch-LCD-2.8C (Redonda 2,8″)

Tela redonda com toque capacitivo onde os agentes giram em um anel como um mostrador (9 agentes por volta, com o selecionado em destaque no topo).

| Início | Detalhe | Pergunta | Em Wi-Fi | Código Bluetooth |
| --- | --- | --- | --- | --- |
| <img src="images/devices/round-28-home.png" width="160" alt=""> | <img src="images/devices/round-28-detail.png" width="160" alt=""> | <img src="images/devices/round-28-prompt.png" width="160" alt=""> | <img src="images/devices/round-28-wifi.png" width="160" alt=""> | <img src="images/devices/round-28-bluetooth.png" width="160" alt=""> |

- **Destaques:** anel laranja sólido para quem espera você; anel tracejado para quem terminou sem leitura; arco laranja na borda aponta para agentes esperando fora da vista atual (após `10 s` sem toque, o anel gira automaticamente até eles sem responder nada sozinho).
- **Gestos:** arrastar no anel gira a roda; deslizar no centro troca agente; tocar no centro abre detalhe/prompt; **pinça com dois dedos** volta ao início; segurar botão *Stop* por `1 s` encerra o agente.

---

## Waveshare ESP32-S3-Touch-LCD-2.1 (Redonda 2,1″)

Mesma mecânica em anel da versão 2,8″, em formato compacto de mostrador de relógio (`7` agentes por volta e toque de dedo único, sem pinça).

| Início | Concluído | Detalhe | Prompt | Entrando no Wi-Fi |
| --- | --- | --- | --- | --- |
| <img src="images/devices/round-21-home.png" width="140" alt=""> | <img src="images/devices/round-21-done.png" width="140" alt=""> | <img src="images/devices/round-21-detail.png" width="140" alt=""> | <img src="images/devices/round-21-prompt.png" width="140" alt=""> | <img src="images/devices/round-21-wifi.png" width="140" alt=""> |

---

## Waveshare ESP32-S3-Touch-LCD-4 (Quadrada 4″)

Grade completa `4×4` desenhada em 2/3 da escala da UI Flutter do painel de mesa.

| Grade 4×4 | Needs you | Cartão | Permissão | Entrando no Wi-Fi |
| --- | --- | --- | --- | --- |
| <img src="images/devices/lcd4-home.png" width="160" alt=""> | <img src="images/devices/lcd4-needs-you.png" width="160" alt=""> | <img src="images/devices/lcd4-card.png" width="160" alt=""> | <img src="images/devices/lcd4-permission.png" width="160" alt=""> | <img src="images/devices/lcd4-wifi.png" width="160" alt=""> |

- **Gestos:** toque no tile abre o cartão; deslizar ou tocar nas barras inferiores troca de página; deslizar à direita na página 1 (ou tocar no marcador à esquerda das barras) abre **Needs you**; *Stop* exige duplo toque de segurança ("tap again to stop").

---

## Waveshare ESP32-S3-Touch-AMOLED-1.8

Tela AMOLED pequena de alto contraste com lista contínua `2×2` rolável.

| Início | Needs you | Cartão | Permissão | Wi-Fi | Bluetooth |
| --- | --- | --- | --- | --- | --- |
| <img src="images/devices/amoled18-home.png" width="135" alt=""> | <img src="images/devices/amoled18-needs-you.png" width="135" alt=""> | <img src="images/devices/amoled18-card.png" width="135" alt=""> | <img src="images/devices/amoled18-permission.png" width="135" alt=""> | <img src="images/devices/amoled18-wifi.png" width="135" alt=""> | <img src="images/devices/amoled18-bluetooth.png" width="135" alt=""> |

- **Destaques:** lista até `3` subagentes trabalhando no cartão, contagem no cabeçalho de quem aguarda vs. quem executa e proteção para cantos arredondados da tela.

---

## LilyGO T4-S3 (AMOLED 2,41″)

Layout vertical AMOLED `2×3` rolável com critters maiores e métricas uma por linha no cartão.

| Início | Needs you | Cartão | Pergunta | Entrando no Wi-Fi |
| --- | --- | --- | --- | --- |
| <img src="images/devices/t4s3-home.png" width="135" alt=""> | <img src="images/devices/t4s3-needs-you.png" width="135" alt=""> | <img src="images/devices/t4s3-card.png" width="135" alt=""> | <img src="images/devices/t4s3-question.png" width="135" alt=""> | <img src="images/devices/t4s3-wifi.png" width="135" alt=""> |

---

## Waveshare ESP32-S3-LCD-1.47B (Barra Horizontal)

Mini display paisagem `320×172` apenas para visualização via USB (`BOOT` alterna agente por `30 s`; segurar `BOOT` exibe o mini-board *Needs you*), com LED RGB piscando laranja quando algum agente aguarda você.

| Aguardando | Trabalhando | Needs you (segurar BOOT) | Aguardando aprovação |
| --- | --- | --- | --- |
| <img src="images/devices/lcd147-waiting.png" width="180" alt=""> | <img src="images/devices/lcd147-running.png" width="180" alt=""> | <img src="images/devices/lcd147-needs-you.png" width="180" alt=""> | <img src="images/devices/lcd147-approval.png" width="180" alt=""> |

---

## Painel de Mesa (`4″, 720×720`)

Hardware baseado em Raspberry Pi CM4 (*Wall Panel*) rodando o app Flutter completo via Wi-Fi TLS 1.3 (`agentctl pair desk-panel --bundle -`).

| Board | Needs you | Detalhe | Permissão | Pergunta |
| --- | --- | --- | --- | --- |
| <img src="images/panel-board-v4.png" width="150" alt=""> | <img src="images/panel-needs-you-v3.png" width="150" alt=""> | <img src="images/panel-detail-v4.png" width="150" alt=""> | <img src="images/panel-permission-v3.png" width="150" alt=""> | <img src="images/panel-question-v4.png" width="150" alt=""> |

---

## Construa seu próprio dispositivo

Qualquer placa com porta serial USB pode participar usando o protocolo [Deck Link](link/protocolo-deck-link.md), o kit em C `firmware/deck-link` (exemplos de LED de status, OLED com botão e encoder rotativo) e o roteiro em [Novo Dispositivo Deck Link](link/novo-dispositivo.md).
