---
name: html-component-preview
description: Cria e mantém previews HTML persistentes da Tokibi com um fluxo visual e um componente interativo para inspecionar telas isoladamente. Use quando o usuário pedir um preview, demonstração navegável ou bancada visual de uma parte da aplicação.
---

# Previews HTML funcionais da Tokibi

Crie um arquivo HTML final que ajude a entender o fluxo e a experimentar a
parte solicitada da aplicação. Um preview deve combinar um diagrama legível do
fluxo com a representação interativa do componente; uma imagem estática ou um
diagrama sem interação não atende a esse propósito.

## Antes de criar ou atualizar

1. Leia `HANDOFF.md` e `AGENTS.md` e confira as instruções locais da pasta do
   componente.
2. Identifique no código a origem real do componente, seus estilos, estados,
   eventos, contratos e dependências. Não trate screenshot, protótipo ou este
   preview como fonte da implementação.
3. Siga as regras de design, responsividade e fronteiras definidas em `AGENTS.md`,
   `ui-design-governance/SKILL.md` e `responsive-ui-governance/SKILL.md`
   (não dependa de `.learn/guidelines/` legado ausente).

## Construção

- Grave o HTML final em **`previews/<escopo>/<nome-descritivo>-preview.html`**
  (ex.: `previews/tokibi-esp32-c3-supermini/tokibi-esp32-c3-supermini-preview.html`).
  Nunca salve previews `.html` dentro de `previews-pixel-arts/` nem em diretórios
  externos de `scratch`. Reaproveite o arquivo existente quando ele já representar
  a mesma tela ou componente. O diretório e seus previews são artefatos mantidos;
  não apague um preview válido durante limpeza ou refatoração.
- Se o preview depender de imagens locais (`.png`, `.gif`, `.svg`) geradas em
  `previews-pixel-arts/<escopo>-arts/`, espelhe uma cópia limpa na própria pasta
  `previews/<escopo>/` (ou em `assets/` dentro dela) para que o preview funcione
  de forma autocontida via `file://` sem acoplar o HTML a outras subpastas.
- Inclua no próprio HTML: nome e objetivo do preview, caminho da origem real,
  data de atualização, instrução curta para abrir, diagrama do fluxo e área
  interativa. Prefira SVG inline para o diagrama, para que continue visível sem
  serviço externo.
- Faça a área interativa importar/renderizar o componente real sempre que
  suas dependências permitirem. Use dados de demonstração explícitos e
  adaptadores locais para serviços externos. Não conecte o preview a contas,
  credenciais, banco ou dados de produção.
- Permita experimentar as interações importantes do recorte, incluindo estados
  relevantes de carregamento, vazio, erro, seleção ou confirmação. Use
  dados sintéticos de demonstração; ações que normalmente gravariam dados devem alterar
  apenas o estado local do preview.
- O diagrama deve representar o fluxo efetivamente observado no código ou
  indicar claramente quando descreve uma proposta. Conecte ação/entrada,
  componente e resultado/estado de forma compreensível.
- Mantenha o artefato útil em viewport estreita e larga, com rótulos, foco
  visível e controles acessíveis. Preserve identidade Tokibi sem copiar
  assets, código ou marca de referências externas sem proveniência e licença.
- Não adicione bibliotecas, scripts de build ou infraestrutura só para gerar um
  único preview. Use as dependências e o servidor de desenvolvimento já
  disponíveis quando forem suficientes.

## Manutenção e verificação

- Quando o componente mudar, localize os previews relacionados e atualize os
  que ficaram desatualizados. Registre no cabeçalho a origem, o modo
  (implementação real ou simulação), a data e limitações conhecidas.
- Mantenha `previews/README.md` como índice: nome do artefato, componente de
  origem, modo, como abrir e último estado conferido (e mantenha `.gitignore`
  atualizado quando a nova pasta `previews/<escopo>/` precisar de rastreamento).
- Salve capturas de tela, probes HTML/DOM, perfis temporários de navegador e
  arquivos `*-evidence.json` exclusivamente dentro do repositório em
  `target/<escopo>/` (nunca em pastas externas `brain/.../scratch`), e promova
  testes JSDOM/contrato persistentes para `apps/windows/tests/`.
- Ao concluir um preview solicitado, abra o HTML no navegador disponível e
  confira a interação e os tamanhos relevantes. Relate precisamente se a
  inspeção visual ocorreu; não declare o preview aprovado apenas porque o
  arquivo foi escrito.
- Um preview facilita exploração e revisão, mas não substitui testes, revisão de acessibilidade nem validação de produção.
  Não execute testes ou builds que o usuário não pediu; diferencie a inspeção
  do HTML dessas outras evidências.
