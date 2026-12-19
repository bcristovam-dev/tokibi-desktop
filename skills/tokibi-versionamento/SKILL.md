---
name: tokibi-versionamento
description: Registra cada entrega do Tokibi Desktop Windows no CHANGELOG.md, sincroniza a versão do app e prepara releases do GitHub. Use para ajustes do software, mudanças de dependências distribuídas e preparação ou confirmação de releases.
---

# Versionamento do Tokibi Desktop

## Em cada entrega do Windows

1. Confira o `git status`, o topo do `dev_diary.md` e o `CHANGELOG.md`. Trate os ajustes que compõem a mesma entrega como uma única alteração de versão. Consultas e tarefas exclusivamente editoriais entram no diário quando cabível.
2. Após a primeira release, avance a versão ao concluir qualquer entrega que altere código, recursos ou dependências do app. Se a entrega já inclui o incremento correspondente, só complemente a seção dessa versão. O `apps/windows/package.json` é a referência da versão do produto.
3. Classifique pela alteração de maior impacto. Enquanto estiver em `0.x`, use `patch` para correções, segurança e ajustes compatíveis (`0.1.0` → `0.1.1`) e `minor` para funcionalidades ou mudanças relevantes de contrato (`0.1.1` → `0.2.0`). Documente migrações e incompatibilidades. A transição para `1.0.0` marca a decisão de estabilizar os contratos públicos. Depois disso, `major` indica quebra de compatibilidade em um contrato público estável.
4. Em `apps/windows`, execute `npm run version:bump -- <patch|minor|major> "Resumo em uma linha"`. O comando sincroniza npm, Tauri, a crate do app e seus lockfiles e abre a seção em desenvolvimento no `CHANGELOG.md`. Acrescente os demais itens da entrega na mesma seção e rode `npm run version:check`. As crates compartilhadas, o Companion e o firmware seguem versões próprias.
5. Registre a entrega e as verificações em `dev_diary.md`. A versão mais recente pode estar em desenvolvimento mesmo quando a última release publicada é anterior. Quando uma entrega sucede uma versão que ficou sem release própria, o changelog conserva as duas seções e marca a anterior como `Não publicada`.

## No preparo de releases

- Siga o [procedimento de release do Windows](../../docs/releases-windows.md). A primeira versão planejada é `0.1.0`, que identifica o instalador já verificado. A tag usa o prefixo `v` e aponta para o commit correspondente aos artefatos.
- Confira a versão, a origem do instalador novo e o SBOM da mesma build. Faça a verificação de vulnerabilidades com o Grype quando disponível e use o changelog para preparar as notas da release.
- Use data real para marcar a versão publicada, depois de confirmar a release no GitHub. O registro da publicação no changelog faz parte da mesma versão.
- Operações remotas como enviar tags, subir binários ou publicar releases dependem de autorização para a ação solicitada.
