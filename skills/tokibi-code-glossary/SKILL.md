---
name: code-glossary
description: Cria e mantém o glossário PT-BR de linguagens, tipos, palavras-chave, funções e parâmetros do código próprio do Tokibi.
---

# Glossário técnico do código

Use esta skill quando alguém pedir explicação de código ou quando uma mudança introduzir uma linguagem, tipo, função, parâmetro, contrato ou convenção que dificulte a leitura por quem está começando.

## Fonte canônica

Mantenha o glossário em [`docs/conceitos/glossario-tecnico-de-codigo.md`](../../../docs/conceitos/glossario-tecnico-de-codigo.md). Os comentários na definição da função continuam sendo a fonte mais próxima para o contrato de cada parâmetro; o glossário traduz os conceitos e aponta para os símbolos reais.

## Processo

1. Confira assinatura, tipo, chamadores e comportamento no código. Não deduza direção, unidade, nulabilidade, propriedade ou efeitos só pelo nome do parâmetro.
2. Separe fatos da linguagem (por exemplo, referência C++ ou `Result` Rust), convenções do Windows e decisões específicas do Tokibi.
3. Explique em PT-BR simples, com um exemplo concreto do projeto. Expanda siglas na primeira ocorrência e explique abreviações técnicas sem pressupor conhecimento prévio.
4. Para cada função pública ou não trivial documentada, registre propósito, parâmetros individualmente, direção, retorno/erros e efeitos relevantes. O comentário fonte e o glossário devem concordar; não copie blocos longos sem necessidade.
5. Atualize o mapa de módulos quando adicionar ou remover arquivos próprios em `apps/`, `crates/` ou `platform/`. Registre funções e tipos centrais por arquivo; inclua callbacks e auxiliares quando forem importantes para entender ciclo de vida, acesso ao sistema, concorrência ou dados.
6. Mantenha explícito o estado da cobertura. Não chame o mapa de completo se houver módulos próprios ainda não inventariados.
7. Exclua `node_modules`, `target`, `dist`, arquivos gerados, caches, dependências e cópias upstream. Explique um tipo externo somente quando ele aparecer numa fronteira do Tokibi e for necessário para entender o código próprio.
8. Atualize `docs/conceitos/README.md`, `docs/README.md`, `README.md` e o índice de skills quando a organização mudar; após toda alteração de código ou comportamento concluída, sincronize `CHANGELOG.md`, `DEV_DIARY.md` e `HANDOFF.md` conforme `project-docs`.

## Estrutura das entradas

- **Termos e sintaxe:** conceito em palavras simples, como aparece no Tokibi, exemplo curto e link para a definição real.
- **Função:** assinatura real, responsabilidade, cada parâmetro, retorno, erros e efeito colateral quando houver.
- **Tipo/classe/struct/enum:** o que representa, quem o cria/possui, campos ou estados relevantes e limites.
- **Linguagem/módulo:** onde é usada no projeto e qual responsabilidade tem; não transformar o glossário num manual genérico da linguagem.

Quando o comportamento ainda for proposta, depender de XAML privado, não tiver chamador ou não tiver validação runtime, marque essa condição. Preserve nomes de código exatamente como escritos para que possam ser pesquisados.
