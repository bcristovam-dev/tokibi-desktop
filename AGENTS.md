# Tokibi Desktop

## Como usar as skills do repositório

As skills locais ficam em `skills/`. Antes de iniciar uma tarefa, confira o catálogo abaixo e leia o `SKILL.md` de cada skill que se aplica ao trabalho. Se o usuário solicitar uma skill pelo nome, consulte o arquivo correspondente. Leia os recursos complementares apenas quando forem necessários.

| Skill | Quando usar |
| --- | --- |
| [`code-comments`](skills/tokibi-code-comments/SKILL.md) | Ao criar, alterar ou revisar código. Orienta os comentários em PT-BR sobre funções, parâmetros, tipos e iterações. |
| [`code-glossary`](skills/tokibi-code-glossary/SKILL.md) | Ao explicar código ou introduzir contratos, tipos e convenções que precisem de contexto para quem está começando. |
| [`desktop-security`](skills/tokibi-desktop-security/SKILL.md) | Ao lidar com permissões, IPC, arquivos, processos, rede, dados locais, credenciais, integrações, logs ou distribuição. |
| [`html-component-preview`](skills/tokibi-html-component-preview/SKILL.md) | Ao criar ou manter um preview HTML navegável de uma tela ou componente. |
| [`performance-observability`](skills/tokibi-performance-observability/SKILL.md) | Ao auditar ou melhorar consumo de RAM, CPU, threads, timers, WebViews, IPC e observabilidade. |
| [`tokibi-wallpaper-scenes`](skills/tokibi-wallpaper-scenes/SKILL.md) | Ao criar ou ajustar cenários, animações ambientais, terrenos dos ícones ou recursos de wallpaper. |

Para recuperar o contexto operacional recente, consulte o [handoff](handoff.md); para histórico completo de entregas e geração de mensagens de commit, utilize sempre o [diário de desenvolvimento](dev_diary.md). Para referências mencionadas por uma skill, confira primeiro os caminhos deste repositório. Se uma referência estiver ausente, siga com as instruções disponíveis e registre a ausência quando ela limitar a entrega.

## Diário de desenvolvimento persistente

Mantenha o arquivo [dev_diary.md](dev_diary.md) atualizado de forma persistente a cada dia de desenvolvimento com entrega de código, recursos, builds ou documentação técnica:

- Leia as entradas mais recentes de `dev_diary.md` ao iniciar uma tarefa para alinhar decisões, contratos e mudanças recentes do projeto.
- Utilize o `dev_diary.md` (alinhado ao `git status` / diff atual) como fonte oficial para estruturar as mensagens de commit do repositório, substituindo o `handoff.md` nessa função.
- Ao concluir alterações no repositório, adicione ou atualize a seção da data atual (`## AAAA-MM-DD`, mais recentes primeiro) descrevendo objetivamente o que mudou, os arquivos principais afetados e os checks executados após a última edição.
- Registre apenas alterações e verificações realmente observadas na sessão ou em histórico Git confirmado.

Atualize o catálogo acima ao adicionar, renomear, mover ou remover uma skill local.
