---
name: tokibi-reorganizacao
description: Reorganiza partes existentes do Tokibi Desktop. Use em pedidos de reformulação, revisão de navegação, realocação de controles para Ajustes, movimentação de arquivos e limpeza de recursos, duplicatas ou módulos antigos.
---

# Reorganização do Tokibi Desktop

1. Leia o [mapa e plano de reorganização](../../docs/reorganizacao-do-tokibi.md), as entradas recentes do diário e o estado do Git. Use o mapa para escolher uma frente coesa e identificar mudanças em andamento.
2. Para cada item da rodada, confira quem usa, onde o usuário encontra, quem mantém o estado e o que depende da localização atual. Registre a decisão e a evidência. Use as categorias manter, mover, consolidar, arquivar ou remover conforme o caso.
3. Em Ajustes, agrupe preferências e integrações duráveis pelo assunto que a pessoa procura. Mantenha ações de uso frequente, editores, prévias e escolhas do item atual junto ao recurso. Quando houver dois pontos de entrada, use um atalho para o responsável pela configuração.
4. Ao mover código ou arquivos, atualize imports, URLs de assets, scripts, manifests e links afetados na mesma rodada. Busque consumidores indiretos, inclusive nomes resolvidos em runtime e referências em instaladores. Examine referências, proveniência e estado Git antes de remover algo. Se o uso estiver incerto, registre o que falta verificar.
5. Preserve a leitura das preferências existentes e os limites de acesso definidos para cada janela. Quando um caminho persistido ou formato realmente precisar mudar, valide a migração com dados anteriores e em mais de uma execução. Aplique as skills locais de código, segurança, desempenho ou arte quando aquela frente exigir.
6. Confira as entradas normais do app e os atalhos envolvidos. Atualize o mapa com as decisões da rodada, o diário com a evidência e o changelog quando houver efeito para o usuário.
