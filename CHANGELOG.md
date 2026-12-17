# CHANGELOG — Tokibi Desktop

Este arquivo registra as mudanças notáveis do projeto, começando pelas mais recentes. Cada versão publicada deve ter número, data, resumo curto e uma lista do que mudou.

> Os manifestos do app Windows indicam `0.1.0`, mas não encontrei tags de release. Por isso, não atribuí versões nem datas retroativas.
> **Regra persistente:** em toda mudança funcional do app, atualize a seção da versão vigente nesta mesma entrega. Mantenha mudanças não publicadas em desenvolvimento e registre versão e data reais somente quando houver publicação confirmada.

## [0.1.0] - Em desenvolvimento

**Resumo:** início do controle de mudanças, com recursos recentes dos agentes e do ESP32 Deck.

### Ajustes

- A engrenagem organiza os controles em **Ambientes**, **Notch**, **Agente Windows-Use** e **Dados e privacidade**. O atalho global de teclado passa a ficar em **Ajustes → Notch**, com acesso direto à aba Notch.

### Rotinas

- A tela **Rotinas** reúne tarefas por dia e o Windows-Use. Dá para adicionar, editar, concluir e remover itens, além de usar o título de uma tarefa para preencher um rascunho do assistente.
- O Top Notch e o Taskbar Notch têm o atalho **Abrir Rotinas no Tokibi** em seus painéis compactos de Rotinas.

### Notch

- Corrigido o carregamento do sprite Material das abas personalizadas no modo de desenvolvimento.
- As abas personalizadas do Top Notch e do Taskbar Notch podem receber um ícone Material. O editor mostra a escolha ao lado do nome, e a navegação usa o mesmo símbolo ao lado da aba.
- **Configurar Notch** usa um único seletor de Top Notch ou Taskbar Notch para **Abas**, **Widgets do Painel** e **Comportamento**. A prévia ocupa uma coluna proporcional aos ajustes, e a mídia compartilhada aparece abaixo dela.
- **Editar abas → Nova aba** cria abas personalizadas no Top Notch e no Taskbar Notch. Cada aba tem uma grade 12×6 para adicionar, mover e redimensionar widgets. As novas abas também podem ser reordenadas, ocultadas ou escolhidas como iniciais.
- Os cartões dos dois Notches organizam título, leitura principal, gráficos e ações conforme o conteúdo. Mídia aproxima capa e faixa, Clima alinha temperatura e ilustração e Rede separa recebimento de envio.
- Os cartões dos dois Notches usam fundo preto e bordas discretas. Ilustrações, gráficos e indicadores mantêm seus destaques de cor.
- **Widgets do Painel** ganhou um catálogo com busca e filtros por grupo. Cada item pode entrar no Top Notch, no Taskbar Notch ou nos dois. Os cartões receberam desenhos de relógio, clima e trajetória solar, capa de mídia com progresso e gráficos de uso do computador.
- **Widgets do Painel** permite montar a aba Widgets separadamente para o Top Notch e o Taskbar Notch. A seleção inicial oferece cartões compactos de relógio, calendário, clima, mídia e métricas do Windows. As páginas 12×6 do Android continuam com seu próprio editor.
- **Editar abas** permite reordenar, ocultar e escolher a aba inicial separadamente no Top Notch e no Taskbar Notch. A configuração antiga da aba inicial é reaproveitada nos dois perfis.

### Painel

- **Pet do Desktop** reúne a prévia, o XP e as evoluções, com os testes numa seção recolhível. Qualquer forma da Succubus pode ser escolhida direto no cartão de evolução. A escolha acompanha a Succubus na barra e preserva o progresso salvo.
- Em **Dispositivos**, o menu lateral alterna entre **ESP32 Deck** e **Android**. O Deck abre direto no Lago, com **Sessões**, **Placa** e **Ajustes da prévia** na mesma navegação. O Android reúne APK, conexão USB e pareamento por QR.
- **Painel** reúne Páginas, Pet, Dispositivos e Widgets da barra. **Configurar Painel** abre Geral, Atalhos, Regras, Webhooks e Avançado dentro do módulo.
- **Páginas**, **Pet** e **Dispositivos** aparecem à esquerda do conteúdo. Em janelas estreitas, a navegação fica acima da área de trabalho.
- **Abrir catálogo** fica no menu do Painel. **Descartar** e **Salvar** ficam no cabeçalho do módulo.
- Em **Painel → Páginas**, o editor 12×6 e o Mapa de 133 widgets compartilham a página ativa, as opções e o rascunho de configuração.
- As prévias **Enquadrado**, **Tela 12×6** e **ESP32-S3** usam a composição do Notch e cartões de fundo sólido com cores por função. O modo **Eventos de exemplo** permite reproduzir e avançar cenários locais.
- O relógio analógico e o medidor em anel ocupam melhor o espaço disponível. Listas da Steam, barras de Progresso do tempo e o aviso do Botão grande se ajustam a cartões menores.

### Barra de tarefas

- **Mostrar pet na barra** fica junto de **Aplicar visual do Tokibi**. Os controles Música, Foco e Relógio ficam em **Painel → Widgets da barra**, acessível pelo botão **+** da barra.
- **Preferências do Windows** mostra posição, ícones e ocultação em um grupo e opções de monitores e agrupamento em outro. O resumo fica ao lado do acabamento em janelas largas e mantém o atalho para os ajustes do Windows.

### Agentes no ESP32 Deck
- **Placa** abre na **Prévia do visor**, com as telas disponíveis junto ao visor e os ajustes visuais em um cartão. **Gerenciar placa** reúne Conexão, Rede, Atualizações e OpenBot. O atalho de conexão abre **Painel → Configurar Painel → Geral → Dispositivos**, onde ficam **Estado compacto** para a ES3C35P e RGB565 para receptores compatíveis.
- O Lago exibe a ficha quando há um agente e mostra os avisos de atenção e conclusão conforme aparecem. A lista vazia tem um único acesso à demonstração.
- **Hooks do Codex:** a aba Codex oferece status, prévia, instalação opt-in e desfazer. A escrita fica limitada a `<agente>/.codex/hooks.json`; hooks de terceiros são preservados, e o Tokibi não altera o `config.toml` nem a confiança global.
- **Atividade recente do OpenBot:** estimativa baseada somente em nomes de pastas e metadados `modified` de `.jsonl` em `~/.claude/projects`, vinculados pelo sufixo do ID do agente. A janela é de 45 s; os limites são 1.024 pastas, 64 arquivos por pasta e 300 ms cooperativos por rodada. O leitor não abre conteúdo nem registra ou persiste nome, caminho ou data; guarda só um booleano. Pedido pendente tem prioridade sobre atividade recente, que tem prioridade sobre parado. Na observação registrada, Codex sem vínculo ficou em “esperando/parado”; isso não é uma regra geral. O indicador é estimativa, não prova de trabalho ou conclusão.
- **Placa:** o firmware existente já interpreta o status `work`; a integração não exigiu firmware novo.
- O boot animado da ES3C35P volta a usar a animação original de 48 quadros. O boot local da Succubus de 80 quadros pode ser selecionado no build com `TOKIBI_BOOT_SUCCUBUS=ON`.

### Correções
- **Hooks do Codex falhavam no Windows (`hook exited with code 1`):** o Codex executa hooks pelo PowerShell, que não roda um caminho entre aspas sem o operador `&`. O gerador agora grava também `commandWindows` nos handlers do Codex (hooks globais e de agentes OpenBot); `command` e os hooks de Claude e Antigravity não mudam. Quem já instalou precisa reinstalar e confiar de novo em `/hooks`.
- **Prévia da placa sem o fundo do lago:** no app compilado, a prévia do ESP32 (aba Placa) aparecia só com a cor lisa de reserva, porque o CSS apontava para `./deck/lago-carmesim-*.png`, que resolvia para `/assets/deck/` (inexistente). O caminho agora é `/deck/…`, a pasta `public` correta; as cenas de dia e noite voltam a carregar.

### Succubus
- O Deck identifica os testes que afetam o progresso salvo da Succubus. **Próxima fase** respeita a última forma do pet e conserva o XP acumulado.
- Sincronização do pet entre app e placa e patrulha na barra de tarefas com efeitos por forma e apoio do Imp.

---

Em cada mudança funcional do app, atualize esta seção na mesma tarefa usando a versão vigente nos manifestos Windows. Ao publicar, converta o cabeçalho para `## [X.Y.Z-beta] - AAAA-MM-DD` com o número e a data reais, e abra a seção da próxima versão em desenvolvimento. Não invente versões ou datas.
