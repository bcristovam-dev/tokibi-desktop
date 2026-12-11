---
name: pixel-art-2d-governance
description: Direciona a criação, composição de paletas, rig modular, animação por sprite sheet e crítica visual de ativos pixel art 2D no Tokibi (botões, molduras e ícones em `tools/` e `apps/windows/assets/skills-icons/`).
---

# Governança de Pixel Art 2D (Tokibi)

Use sempre que criar, reconstruir ou animar placas, molduras, ícones de classe, caixas de skills ou sprite sheets pixel art 2D no repositório (scripts `tools/build_*.py` e assets em `apps/windows/assets/skills-icons/`).

Baseia-se em quatro papéis complementares aplicados antes, durante e após a geração dos quadros:

## 1. Palette Smith — Paleta Oficial *Tokibi Notch Black* (Preto + Verde + Azul)

- **Nunca sombrear apenas com preto neutro sem contraste ou fundos roxos:** a base oficial Dark Fantasy do Tokibi segue o **Preto do Notch macOS e da moldura principal** (`#060709` contorno absoluto, `#090a0d` poço de fundo, `#0c0e13` / `#12161e` cartões e grafite forjado `#1a1e27`), usando **Verde Esmeralda (`#58d6a0`)** e **Azul Elétrico (`#59aaff`)** como cores estruturais principais (evitando fundos violetas/roxos na estrutura geral).
- **Rampas enxutas (`3` a `5` tons por material):** evite ruído e *banding* excessivo em áreas pequenas; use variação em grade esparsa apenas onde simular madeira, pergaminho, ferro forjado ou pedra rúnica.
- **Contraste dedicado à UI:** superfícies que recebem texto ou ícones internos permanecem em Preto Notch fosco (`#090a0d` / `#0c0e13`) para preservar leitura imediata em `1:1` sobre telas até `2K`.
- **Estados semânticos claros:**
  - `locked`: ardósia/carvão frio dessaturado, sem brilho ativo e travada no Quadro `0`.
  - `available`: acento verde-esmeralda (`#58d6a0`) nos selos/cantos + esporos sutis indicando investimento liberado.
  - `in_progress` / selecionada: azul elétrico (`#59aaff`) nos conectores/arcos ativos e acento próprio da classe mantendo leitura do título.
  - `mastered`: realce nobre esmeralda/bronze nas cantoneiras sem ofuscar o ícone central.

## 2. Rig Builder — Decomposição em Camadas, Alinhamento por Classe e Bounds `2K`

- **Aderência estrita à moldura da classe (`Frame + class/`):** cada árvore de `10` skills de uma classe (`Barbarian`, `Wizard`, `Druid`, `Priest`, `Bard`, `Paladin`, `Sorcerer`, `Fighter`, `Warlock`, `Hunter`, `Necromancer`, `Rogue`) utiliza **exclusivamente a moldura canônica extraída de `dnd-icons/Frame + class/<Classe> + frame.png`** seguindo exatamente o mapeamento e a ordem de slots `1..10` da prancha da classe. **Nunca misture molduras genéricas `Ramki 1..3` ou de outra classe sobre os nós da árvore.**
- **Separação estrita de camadas funcionais:** molde externo do card (`188×176 px`), moldura canônica da classe (`128×128 px`), sprite animada da skill (`64×64 px`), badge `0/5`, divisória, título/estado e partículas nunca colidem nem se sobrepõem.
- **Respeito absoluto às dimensões (`1:1` até `2K`):** todo sprite estático ou quadro de sprite sheet permanece dentro da caixa alvo sem vazar pixels para placas vizinhas do carrossel, setas, selo `0/5`, títulos ou conectores `smoothstep` (portas laterais exatas em `y = altura / 2`).
- **Âncoras e portas explícitas:** texto PT-BR em placas e regiões que encostam em conectores têm máscara protegida para não sofrerem recorte nem deslocamento entre quadros.

## 3. Animation Director — Roteiros Individuais, Scenes Vivas (`32-128` Quadros) e Previews `.gif`

- **Identidade por superfície e contagem mínima:**
  - *Botões de Classe, Auras VFX e Caixas DAG:* ciclo fechado de no mínimo **`12` quadros** (`steps(12)` — placas `156×648`, VFX `180×912`, caixas DAG `188×2112`).
  - *Skills individuais (`class-skills`), Relíquias, Ícones e Cenas (`scenes`):* ciclo completo entre **`16` e `24` quadros** (`16`, `18`, `20` ou `24` quadros conforme a cadência física/mágica), evitando ciclos curtos artificiais.
- **Criação obrigatória de `scenes` por módulo e contexto de tela:** além de ícones, botões e molduras isoladas, todo trabalho pixel art 2D deve projetar e entregar **`scenes` vivas coerentes com a tela e seus estados** (ex.: *repouso / sessão limpa*, *carregamento / invocação ativa*, *ambiente / atrio / altar*, *alerta / indisponível*), com profundidade arquitetônica em Preto Notch (`#060709`–`#12161e`), fontes de luz animadas (lanternas, chamas, runas, círculos arcanos, partículas determinísticas) e separação estrita para nunca sobrepor controles ou janelas nativas (`HWND` WebView2).
- **Roteiro individual obrigatório:** antes de gerar quadros ou sprite sheets, cada sprite animável e cada *scene* deve possuir roteiro próprio documentado em `4` atos contínuos:
  1. *Antecipação (`0%–24%`):* preparação, recuo/carga e foco luminoso inicial.
  2. *Ação / Ápice (`25%–54%`):* golpe, descarga, abertura ou pico máximo de brilho/partículas.
  3. *Ressonância (`55%–79%`):* reverberação, brasas, notas, esporos ou pós-imagem dissipando.
  4. *Retorno ao loop (`80%–99%`):* acomodação suave convergindo exatamente ao Quadro `0` sem salto.
- **Acessibilidade e repouso:** nós `locked` e usuários com `@media (prefers-reduced-motion: reduce)` ficam travados no Quadro `0`.

## 4. Pixel Critic — Auditoria Visual Obrigatória (`.png` + `.gif`)

- **Diretório canônico de previews e regra anti-mistura:** salve todas as pranchas de demonstração (`.png`), animações reais em movimento (`.gif`), mapeamento e tiras de quadros-chave (`12–24q`) em uma **subpasta dedicada por projeto/dispositivo/tema dentro de `previews-pixel-arts/`** (ex.: `previews-pixel-arts/tokibi-esp32-c3-supermini-arts/`, `previews-pixel-arts/tokibi-theme-notch/`), sempre fora do bundle em `apps/windows/assets/`. **Nunca misture** novos hardwares ou novos módulos dentro de `previews-pixel-arts/pixel-art-dark-fantasy/` nem soltos na raiz de `previews-pixel-arts/`. Quando houver bancada/simulador HTML acompanhando as artes, salve o `.html` em **`previews/<projeto>/<nome>-preview.html`** (com cópia local dos ativos usados se necessário) — jamais grave `.html` em `previews-pixel-arts/` e nunca use `scratch` externo (`brain/.../scratch`) para scripts, probes ou capturas (use `tools/`, `apps/windows/tests/` e `target/<projeto>/`).

Antes de exportar assets definitivos para `apps/windows/assets/` ou concluir alterações pixel art:

1. **Gere pranchas estáticas `.png` E previews animados `.gif` reais em `previews-pixel-arts/<projeto>-arts/`** mostrando os ícones, molduras, **`scenes` em movimento** e quadros-chave em cadência fiel (`loop=0`, reamostragem `NEAREST` sem borramento) para **aprovação explícita do usuário** — permitindo validar não só o quadro parado, mas como a animação e as `scenes` respiram de verdade.
2. **Inspecione visualmente as imagens e verifique as animações geradas** conferindo cada pixel e transição entre os atos.
3. **Procure defeitos clássicos:** moldura de classe errada/misturada, sobreposição de badge/título, baixo contraste entre ícone e cor de botão, *jaggies* em curvas/chanfros, *doubles* no contorno de `1 px`, pixels órfãos, degraus `9-slice`, cortes de texto em *scenes* compactas e trepidação de rótulos PT-BR.
4. **Verifique o recorte em `1:1` no container final (até `2K`):** confirme escala inteira/nítida (`image-rendering: pixelated`) e atualize os testes automatizados (`*-dark-fantasy.test.mjs`, `skills-rpg-ui.test.mjs`, `notch-transition-styles.test.mjs`) e a documentação em `docs/arquitetura/`.

## 5. Biblioteca de Workflows Especializados e Regras de Craft (`pixel-art-*`)

Além desta governança central, o repositório conta com as **`13` skills operacionais** adaptadas ao fluxo Tokibi (`pixel-art-studio` como porta de entrada roteando `pixel-art-brief`, `pixel-art-concept`, `pixel-art-new`, `pixel-art-palette`, `pixel-art-draw`, `pixel-art-shade`, `pixel-art-rig`, `pixel-art-animate`, `pixel-art-tileset`, `pixel-art-review`, `pixel-art-fix` e `pixel-art-export`) e com a biblioteca completa de referências em:

- [`references/rules/`](references/rules/README.md): **`63` guias técnicos** (silhueta, curvas sem *jaggies*, *hue-shifting*, materiais, iluminação, anatomia, ciclos de animação, céus, paisagens, paralaxe, arquitetura gótica, perspectivas, VFX, UI `9-slice`, **composição de cenas `91-composition-and-scenes.md`** e **detecção de arte artificial `92-generated-art-tells.md`**).
- [`references/agents/`](references/agents/palette-smith.md): guias dos `4` especialistas (*Palette Smith*, *Rig Builder*, *Animation Director* e *Pixel Critic*).
- [`references/knowledge/palettes.json`](references/knowledge/palettes.json): catálogo de paletas clássicas de referência.
