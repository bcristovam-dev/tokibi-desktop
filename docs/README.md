# Documentação

Esta pasta registra a visão, o estado atual do shell e o plano para o wallpaper vivo. Os itens marcados como pendentes não são capacidades disponíveis nesta build.

## Documentos

- [Visão do produto](visao-do-produto.md): problema, experiência, escopo inicial e princípios de produto.
- [Direção de arte dark gothic](direcao-de-arte-dark-gothic.md): leitura das quatro imagens e tradução da atmosfera para cenas Tokibi.
- [Arquitetura proposta](arquitetura-proposta.md): módulos, fronteiras, dados, integração com o Windows e riscos técnicos.
- [Referência técnica Deskland](referencia-deskland.md): o que existe no repositório público, como informa Tokibi e os limites de reutilização.
- [Roadmap e critérios de aceite](roadmap-e-criterios.md): próximas etapas e condições para considerar o MVP pronto.
- [Protocolo do host](protocolo-host-wallpaper.md): schema JSON Lines, comandos, eventos e limites do helper Windows.
- [Protocolo do host Windows-Use e Memória de Rotina](protocolo-host-windows-use.md): proposta de schema da memória adaptativa, cache de sugestões e contrato IPC com o sidecar Python.
- [Plano ESP32-S3 Deck (`agents-deck` + Tamagotchi 3D + Gadgets)](esp32-s3-agents-deck-tamagotchi.md): arquitetura da 6ª aba `ESP32 Deck`, protocolo bidirecional `TKB2`, migração do firmware/flasher do `tokibi-dock-ai` e guia completo Tripo3D.ai + Blender para iniciantes.
- [Mapa dos companions e Guardiões](companions-guardioes.md): regras de evolução, corações e ações, cobertura da arte existente e decisões em aberto (proposta).
- [Roteiros dos pets (Monster Tamer 192)](pets/roteiros-monster-tamer/README.md): roteiro único em 4 atos para cada uma das 98 criaturas, ovos, eclosão e evolução, com estado de aprovação por par (rascunho).
- [Referência `agents-deck` em PT-BR](referencias/agents-deck-esp32-s3/README.md): documentação completa traduzida (`dispositivos`, `funcionalidades`, `poses-dos-pets`, `gravacao-firmware`, `protocolo-api`, `protocolo-deck-link`, `mcp`, `harnesses`, `roadmap`) com `61` imagens preservadas em `docs/referencias/agents-deck-esp32-s3/images/`.
- [Seleção de ambientes do wallpaper](seguranca/wallpaper.md) registra a validação dos identificadores e o carregamento local das pinturas.
- [Segurança da integração Windows-Use](seguranca/windows-use.md): ameaças (incluindo prompt injection), cofre de credenciais, aprovação humana e kill switch.
- [Glossário técnico do código](conceitos/glossario-tecnico-de-codigo.md) para os termos da integração com o Windows.
- [Substituição da barra de tarefas](seguranca/barra-de-tarefas.md) para permissões, restauração e limites de recuperação.
- [Preview HTML da moldura Notch](../previews/tokibi-vivo/tokibi-vivo-preview.html): estudo standalone da janela Tokibi Desktop.
- [ADR-0001: Deskland como base técnica](decisoes/ADR-0001-produto-proprio.md): decisão de produto, arquitetura híbrida e licença.

## Referências visuais

As quatro imagens fornecidas pelo usuário foram preservadas em [docs/referencias/dark-gothic](referencias/dark-gothic/). Elas informam clima, luz, composição e materiais. Não são instruções funcionais nem exigem reproduzir exatamente edifícios ou personagens.

## Estado

| Tema | Estado |
|---|---|
| Nome do modo Vivo | Provisório |
| Moldura Tokibi Notch | Referência definida pelo usuário; preview criado |
| Direção dark gothic | Preferência visual registrada; tratamento final pendente de estudo |
| Primeiro tema visual | A definir com a direção de arte Tokibi |
| Plataforma | Windows, conforme o escopo atual do Tokibi |
| Referência do host | Arquitetura Deskland estudada; helper próprio C# / WebView2 criado |
| Arquitetura da aplicação | Tauri / Rust / TypeScript com helper Windows C#/.NET implementados |
| Integração da janela com a camada de wallpaper | Ativação experimental no monitor principal |
| Integração dos ícones reais | Retângulos anônimos alimentam áreas atmosféricas na cena ativa; falta validar em diferentes configurações |
| Shell de interface | Inicial, em desenvolvimento |
| Arte final e distribuição | Não iniciadas |

## Como ler estes documentos

“Proposto” descreve uma recomendação para avaliação. “Pendente” exige pesquisa, protótipo ou decisão. A ativação experimental está disponível na build de desenvolvimento do Windows.
