# Tokibi Desktop

## Como usar as skills do repositório

As skills locais ficam em `skills/`. Antes de iniciar uma tarefa, confira o catálogo abaixo e leia o `SKILL.md` de cada skill que se aplica ao trabalho. Se o usuário solicitar uma skill pelo nome, consulte o arquivo correspondente. Leia os recursos complementares apenas quando forem necessários.

| Skill | Quando usar |
| --- | --- |
| [`tokibi-reorganizacao`](skills/tokibi-reorganizacao/SKILL.md) | Ao reformular o que já existe no Tokibi: mover controles para Ajustes, rever a navegação, reorganizar arquivos ou decidir o que consolidar, arquivar ou remover. |
| [`code-comments`](skills/tokibi-code-comments/SKILL.md) | Ao criar, alterar ou revisar código. Orienta os comentários em PT-BR sobre funções, parâmetros, tipos e iterações. |
| [`code-glossary`](skills/tokibi-code-glossary/SKILL.md) | Ao explicar código ou introduzir contratos, tipos e convenções que precisem de contexto para quem está começando. |
| [`desktop-security`](skills/tokibi-desktop-security/SKILL.md) | Ao lidar com permissões, IPC, arquivos, processos, rede, dados locais, credenciais, integrações, logs ou distribuição. |
| [`tokibi-versionamento`](skills/tokibi-versionamento/SKILL.md) | Ao trabalhar em uma entrega que altera o Tokibi Desktop Windows, atualizar versões, registrar o changelog ou preparar e confirmar releases no GitHub. |
| [`html-component-preview`](skills/tokibi-html-component-preview/SKILL.md) | Ao criar ou manter um preview HTML navegável de uma tela ou componente. |
| [`performance-observability`](skills/tokibi-performance-observability/SKILL.md) | Ao auditar ou melhorar consumo de RAM, CPU, threads, timers, WebViews, IPC e observabilidade. |
| [`tokibi-wallpaper-scenes`](skills/tokibi-wallpaper-scenes/SKILL.md) | Ao criar ou ajustar cenários, animações ambientais, terrenos dos ícones ou recursos de wallpaper. |
| [`pixel-art-studio`](skills/pixel-art-studio/SKILL.md) | **Porta de entrada de qualquer trabalho de pixel art 2D** (criaturas, pets, ovos, cenas, ícones, molduras, sprite sheets, animações). Roteia as demais `pixel-art-*`. |
| [`pixel-art-2d-governance`](skills/pixel-art-2d-governance/SKILL.md) | **Obrigatória em todo trabalho de pixel art 2D**: paleta Tokibi, rig, roteiro de animação em 4 atos, auditoria `.png` + `.gif`, e a biblioteca `references/rules/` (63 guias de craft). |
| `pixel-art-brief`, `pixel-art-concept`, `pixel-art-new`, `pixel-art-palette`, `pixel-art-draw`, `pixel-art-shade`, `pixel-art-rig`, `pixel-art-animate`, `pixel-art-tileset`, `pixel-art-review`, `pixel-art-fix`, `pixel-art-export` (em `skills/<nome>/SKILL.md`) | Etapas do fluxo de pixel art, na ordem indicada pelo `pixel-art-studio`. |
| [`pet-roteiros-cenas`](skills/tokibi-pet-roteiros-cenas/SKILL.md) | Ao pedir ou criar **roteiro, animação, cena, ovo, eclosão ou evolução de um pet** (criaturas do Monster Tamer e agentes-criatura). Roteiro em 4 atos por pet, aprovação antes de gerar quadros e cena própria depois. Complementa `pixel-art-2d-governance`. |

Para recuperar o contexto operacional recente, consulte o [handoff](handoff.md); para histórico completo de entregas e geração de mensagens de commit, utilize sempre o [diário de desenvolvimento](dev_diary.md). Para referências mencionadas por uma skill, confira primeiro os caminhos deste repositório. Se uma referência estiver ausente, siga com as instruções disponíveis e registre a ausência quando ela limitar a entrega.

## Diário de desenvolvimento persistente

Mantenha o arquivo [dev_diary.md](dev_diary.md) atualizado de forma persistente a cada dia de desenvolvimento com entrega de código, recursos, builds ou documentação técnica:

- Leia as entradas mais recentes de `dev_diary.md` ao iniciar uma tarefa para alinhar decisões, contratos e mudanças recentes do projeto.
- Utilize o `dev_diary.md` (alinhado ao `git status` / diff atual) como fonte oficial para estruturar as mensagens de commit do repositório, substituindo o `handoff.md` nessa função.
- Ao concluir alterações no repositório, adicione ou atualize a seção da data atual (`## AAAA-MM-DD`, mais recentes primeiro) descrevendo objetivamente o que mudou, os arquivos principais afetados e os checks executados após a última edição.
- Registre apenas alterações e verificações realmente observadas na sessão ou em histórico Git confirmado.
- **Versão e CHANGELOG persistentes.** Após a primeira release, toda entrega que altera o software Windows incrementa a versão do app uma vez e atualiza o `CHANGELOG.md` na mesma entrega. Aplique `tokibi-versionamento` ao iniciar a tarefa e use `npm run version:bump` em `apps/windows` para sincronizar os manifestos e os lockfiles. A seção da versão vigente usa `Em desenvolvimento` até a publicação confirmada. Versões anteriores que ficaram sem release própria são mantidas como `Não publicada`. Use a versão e a data reais ao registrar a publicação.

## Pixel art 2D (persistente)

Sempre que o trabalho envolver pixel art 2D (sprites, pets, criaturas, ovos, cenas, animações, ícones, molduras, tilesets, previews com arte pixelada ou geração de quadros por código), faça antes de desenhar ou gerar qualquer coisa:

- Leia `skills/pixel-art-studio/SKILL.md` e `skills/pixel-art-2d-governance/SKILL.md`, depois a skill da etapa (`pixel-art-animate`, `pixel-art-shade` etc.) e os guias de `skills/pixel-art-2d-governance/references/rules/` que o assunto pedir (por exemplo `05`, `40` a `47` para animação, `50` a `54` para criaturas, `91` e `92` para cenas e arte artificial).
- Escreva o roteiro de cada animação em 4 atos (antecipação, ápice, ressonância, retorno ao quadro 0) antes de gerar os quadros.
- Entregue prancha `.png` e `.gif` em `previews-pixel-arts/<projeto>-arts/` para aprovação, passe pelo `pixel-art-review` e registre no `dev_diary.md`.
- Para roteiro, animação ou cena de pet, siga também `skills/tokibi-pet-roteiros-cenas/SKILL.md`: roteiro por criatura em `docs/pets/roteiros-monster-tamer/`, aprovação do Bryan antes de implementar e cena própria depois.
- Isso vale para código gerador também (por exemplo `tools/pets/`): não basta o resultado "parecer animado".

Atualize o catálogo acima ao adicionar, renomear, mover ou remover uma skill local.
