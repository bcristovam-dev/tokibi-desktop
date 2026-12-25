# Documentação

Referências de produto, arquitetura, operação e segurança do Tokibi.

## Documentos do repositório

- [Guia dos widgets](guia/README.md) ensina a colocar e configurar cada widget, com as contas e as permissões. É feito para quem usa o app.
- [Reorganização do Tokibi](reorganizacao-do-tokibi.md) registra o mapa do projeto, a localização dos controles e as próximas rodadas.
- [Plano da Onda 1 do Painel](reorganizacao-do-tokibi.md#plano-para-concluir-a-onda-1-do-painel) lista as pendências dos widgets, o código reaproveitável e os critérios de aceite no Windows, no Android e na placa.
- [Revisão da Onda 1 no Companion](reorganizacao-do-tokibi.md#revisão-da-onda-1-no-companion) registra a paridade implementada e as verificações em aparelhos ainda pendentes.
- [Onda 2 do Painel](reorganizacao-do-tokibi.md#onda-2-do-painel) registra os lotes de telemetria, áudio, mídia, controle do PC, IA, baterias e Steam e as regras dos cartões.
- [Onda 3 do Painel](reorganizacao-do-tokibi.md#onda-3-do-painel) divide as integrações em lotes e registra as regras dos cartões entregues.
- [Agents Deck como referência do Tokibi](referencias/agents-deck-esp32-s3/README.md) reúne um resumo próprio e links para a documentação e as imagens na origem.
- [Documento do Top Notch](../previews/tokibi-notch/tokibi-top-notch-preview.html) usado na aba Notch, na janela superior e no painel da barra. [Fronteiras da prévia](seguranca/notch-preview.md)
- [Seleção de ambientes do wallpaper](seguranca/wallpaper.md) registra a validação dos identificadores e o carregamento local das pinturas.
- [Segurança da integração Windows-Use](seguranca/windows-use.md): ameaças (incluindo prompt injection), cofre de credenciais, aprovação humana e kill switch.
- [SBOM do Tokibi Desktop](seguranca/sbom.md) descreve como gerar o inventário de dependências e conferir a cobertura do pacote Windows x64.
- [Releases do Windows](releases-windows.md) explica a publicação no GitHub e o fluxo persistente de versões do app.
- [Trilha de apresentação e capturas do README](trilha-midia-readme.md) organiza as rodadas por página e detalha as primeiras mídias de Ambientes.
- [Glossário técnico do código](conceitos/glossario-tecnico-de-codigo.md) para os termos da integração com o Windows.
- [Substituição da barra de tarefas](seguranca/barra-de-tarefas.md) para permissões, restauração e limites de recuperação.
- [ADR-0001: Deskland como base técnica](decisoes/ADR-0001-produto-proprio.md): decisão de produto, arquitetura híbrida e licença.

## Acervo local

Estes materiais dependem da cópia local do projeto.

- [Levantamento de configurações](levantamento-configuracoes.md) lista onde cada cartão se configura e o que ainda pode ficar mais fácil.
- As cópias das traduções e imagens do Agents Deck ficam em `docs/acervo-local/agents-deck-esp32-s3/`, área ignorada pelo Git.
- [Agentes e aprovações no Deck](agentes-no-deck.md) registra o protocolo e as verificações da rodada de 10 de dezembro de 2026.
- [Plano inicial do ESP32-S3 Deck](referencias/agents-deck-esp32-s3/esp32-s3-agents-deck-tamagotchi.md) registra referências, propostas de protocolo e ideias para o pet.
- [Visão do produto](outros/visao-do-produto.md): problema, experiência, escopo inicial e princípios de produto.
- [Direção de arte dark gothic](referencias/dark-gothic/direcao-de-arte-dark-gothic.md): leitura das quatro imagens e tradução da atmosfera para cenas Tokibi.
- [Arquitetura proposta](outros/arquitetura-proposta.md): módulos, fronteiras, dados, integração com o Windows e riscos técnicos.
- [Referência técnica Deskland](outros/referencia-deskland.md): o que existe no repositório público, como informa Tokibi e os limites de reutilização.
- [Roadmap e critérios de aceite](outros/roadmap-e-criterios.md): próximas etapas e condições para considerar o MVP pronto.
- [Protocolo do host](outros/protocolo-host-wallpaper.md): schema JSON Lines, comandos, eventos e limites do helper Windows.
- [Protocolo do host Windows-Use e Memória de Rotina](outros/protocolo-host-windows-use.md): proposta de schema da memória adaptativa, cache de sugestões e contrato IPC com o sidecar Python.
- [Mapa dos companions e Guardiões](companions-guardioes.md): regras de evolução, corações e ações, cobertura da arte existente e decisões em aberto (proposta).
- [Roteiros dos pets (Monster Tamer 192)](pets/roteiros-monster-tamer/README.md): roteiro único em 4 atos para cada uma das 98 criaturas, ovos, eclosão e evolução, com estado de aprovação por par (rascunho).
- [Preview HTML da moldura Notch](../previews/tokibi-vivo/tokibi-vivo-preview.html): estudo standalone da janela Tokibi Desktop.

## Referências visuais

As quatro imagens fornecidas pelo usuário foram preservadas em [docs/referencias/dark-gothic](referencias/dark-gothic/). Elas informam clima, luz, composição e materiais. Não são instruções funcionais nem exigem reproduzir exatamente edifícios ou personagens.
