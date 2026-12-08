# Poses e Animações dos Pets (`docs/pet-poses.md`)

> Referência traduzida de `docs/pet-poses.md`. Define a especificação exata de desenho em grade de pixels para navegador (`pet-poses.js` / `pets.js`), painel Flutter (`critter.dart`) e firmwares ESP32.

---

## 1. A Grade (*Grid*) e Paleta

- Cada célula equivale a `1` pixel lógico do pet (`x` cresce para a direita, `y` cresce para baixo, linhas `0..13`).
- `viewBox` no navegador: `x` de `-2` a `18`, `y` de `-3` a `14` (`20 × 17` células). Auras, balões e acessórios podem ultrapassar o corpo sem serem cortados.
- **Artes base:** `egg` (< 30k tokens), `crack` (>= 30k tokens ou pronto), `baby`, `kid`, `builder` (*grown, strong, mighty, legend*) e `weak` (adulto ou maior em estado fraco).
- **Cores principais:**
  - Corpo: `#FF4D00` (estado fraco: `#B0673F`)
  - Olhos: `#141412` (fraco: `#0A0A0A`)
  - Boca com fome: `#BDB8AD`
  - Bandeira: claro `#F4F0E6` / escuro `#0A0A0A`
  - Acessórios/Balões (`P`): `#FFFFFF`
  - Contorno (*Stroke*): `1` célula preta (`#000000`) ao redor das 4 direções de cada camada opaca para manter contraste inclusive sobre tiles laranja.

---

## 2. Âncoras do Rig (por arte)

| Arte | Olhos `[x,y,w,h]` | Boca | Linhas dos braços (`down, mid, up`) | Linhas dos pés | Caixa do balão | Mini a reboque |
| --- | --- | --- | --- | --- | --- | --- |
| `egg`, `crack` | — | — | — | — | `14, -4` | `16, 11` |
| `baby` | `[5,7,1,2]` `[10,7,1,2]` | `7, 9` | `9, 7, 3` | `12` | `13, -1` | `14, 10` |
| `kid` | `[5,7,1,2]` `[10,7,1,2]` | `7, 9` | `9, 7, 4` | `11, 12` | `14, 0` | `14, 10` |
| `builder` | `[4,5,1,2]` `[10,5,1,2]` | `7, 7` | `7, 5, 2` | `10, 11` | `16, -2` | `16, 9` |
| `weak` | `[3,7,2,1]` `[9,7,2,1]` | `6, 10` | `9, 7, 4` | `11` | `15, 0` | `17, 9` |

---

## 3. Tabela de Poses e Comportamentos

| Pose | Quando ativa | Olhos | Braços | Movimento do corpo | Pés | Balão / Acessório |
| --- | --- | --- | --- | --- | --- | --- |
| `think` | Rodando, sem tool ativa | `glance` | `down / mid` | — | — | Bolinhas de pensamento (`think`) |
| `read` | `Read`, `Grep`, `Glob`, `LS` | `scan` | — | — | — | Lupa (`read`) |
| `bash`, `write` | `Bash`, `Edit`, `Write` | `open` | — | `jog` (`0,4 s`) | `step fast` | Prompt `>_` + cursor piscante |
| `web` | `WebFetch`, `WebSearch` | `up` | — | — | — | Globo (`web`) |
| `plan` | `TodoWrite` | `open` | — | — | — | Checklist (`plan`) |
| `delegate` | `Task`, `Agent` | `open` | `swing` | `jog` | `step` | Mini-pet caminhando ao lado |
| `run` | Outras ferramentas | `open` | `swing` | `jog` | `step` | Reticências `…` |
| `compact` | Compactando contexto | `strain` (`> <`) | — | `squeeze` (achata `1–2` células) | — | Barras de compressão |
| `celebrate` | Ocioso `< 6 s` após turno | `happy` (`^ ^`) | `up / up` | `hop` (`-2` células) | Junto ao corpo | Bandeira quadriculada + faíscas |
| `hungry` | Turno finalizado não visto | `up` | — | — | — | Biscoito + boca mastigando |
| `wait` | Aguardando usuário (`Needs you`) | `up` | — | — | — | Interrogação `?` piscando |
| `err` | Erro de API/processo | `X` | `up / up` | — | — | Exclamação `!` |
| `start` | Iniciando | `open` | — | — | — | Reticências `…` |
| `exit` | Processo encerrado | Pontos | — | — | — | Apenas contorno vazado (`hollow`) |
| `idle` | Ocioso | Fechados | — | — | — | `z z` flutuando |

### Ovos (`egg` e `crack`)
- Balançam lateralmente enquanto o agente trabalha (`prock` / `prk2` mais rápido em `bash`/`write`), achatam em `compact` e pulam com faíscas ao encerrar o turno.
- Quando pronto para chocar (`prdy`), o ovo dá pequenas sacudidas periódicas; na eclosão (`phx`), pisca em branco e o novo pet sobe de baixo para cima (`pborn`).

---

## 4. Prioridade de Regras Visuais

1. Pré-visualizações estáticas (silhuetas futuras ou lista de ovos): sem pose animada.
2. Eclosão (`hatch`) ou descongelamento (`2 s`): roda até terminar sem interrupção.
3. Hibernando (bloco de gelo): fica congelado de olhos fechados; **apenas `wait` (`?`) e `err` (`!`) ainda exibem o marcador ao lado do cubo de gelo** para não esconder pedidos de atenção.
4. Com fome de comida e ocioso: permanece acordado de boca e olhos abertos (sem `z z`).
5. Caso contrário, executa a pose do agente por completo.
6. Em modo `reduced motion` do sistema operacional, exibe apenas o primeiro quadro estático (`la`) sem deslocamento.
