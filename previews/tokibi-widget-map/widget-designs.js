// Cada linha associa o ID real a um leiaute, dado principal, contexto e detalhes de exemplo.
// Os detalhes usam ";" entre itens e "~" entre o rótulo e seu valor auxiliar.
const WIDGET_DESIGNS = `
clock|time|09:08|Segunda-feira, 14 de dezembro|São Paulo~25°;Painel~Conectado
analog|analog|09:08|HORA LOCAL|São Paulo
worldclock|world|09:08|SÃO PAULO · BRT|Londres~12:08;Nova York~07:08;Tóquio~21:08
calendar|calendar|Dezembro|2026|Hoje~Seg, 14
progress|meters|Tempo decorrido|DOMINGO, 13 DEZ|Dia~61%;Semana~93%;Mês~42%;Ano~95%
countdown|timer|08d 04h|ATÉ O LANÇAMENTO|21 de dezembro
pomodoro|timer|24:36|FOCO · SESSÃO 2 DE 4|Pausar;Recomeçar
timer|timer|04:28|TIMER RÁPIDO|1 min;5 min;15 min
stopwatch|timer|01:08.42|VOLTA 03|Pausar;Marcar volta
wordclock|quote|Nove e dez|DA MANHÃ|São Paulo
nextup|timer|Em 28 min|REVISÃO DE DESIGN|Hoje, 15:00
agenda|list|Hoje, 13 dez|3 EVENTOS|Revisão de design~15:00;Pausa~16:30;Sessão de foco~17:00
note|note|Arrumar a bancada|NOTA FIXADA|Separar as referências. Revisar o painel antes das 18h.
checklist|check|Fim de semana|2 DE 4 CONCLUÍDAS|Planejar a semana~✓;Regar as plantas~✓;Revisar o painel;Separar livros
counter|timer|07|CAFÉS NESTA SEMANA|−;+
breathe|ring|Inspire|RESPIRAÇÃO GUIADA|4 s;Começar
quote|quote|Há tempo para fazer bem-feito.|CADERNO DO DIA|Outra frase
label|quote|Estação de trabalho|PÁGINA INICIAL|
battery|ring|74%|BATERIA DO PAINEL|Em carregamento;31 °C
pcswitch|list|Computadores|2 PAREADOS|Estação principal~Ativo;Notebook~Disponível
photos|image|Fim de tarde|ÁLBUM · 06 / 24|Foto de exemplo
companion|companion|Tokibi|EM SESSÃO DE FOCO|Companhia ativa
weather|weather|24°|SÃO PAULO|Parcialmente nublado~27° / 19°
forecast|forecast|Próximas horas|SÃO PAULO|15h~25°;16h~24°;17h~23°;18h~22°;19h~21°
sun|solar|18:48|PÔR DO SOL|Nascer~05:13;Luz do dia~13h 35m;UV~Moderado
air|ring|28|QUALIDADE DO AR · BOA|PM₂.₅~8 µg/m³;PM₁₀~15 µg/m³
moon|moon|Crescente|38% ILUMINADA|Lua cheia~24 dez
stat|chart|37%|CPU · AGORA|+4 p.p. nos últimos 90 s
gauge|ring|62%|MEMÓRIA UTILIZADA|9,9 de 16 GB
chart|chart|486 Mb/s|REDE · ÚLTIMOS 90 S|Download~486;Upload~112
meters|meters|Memória e discos|ESTAÇÃO PRINCIPAL|RAM~62%;VRAM~46%;SSD C:~71%;SSD D:~32%
gpu|meters|GPU · 64 °C|RTX 4070 · VENTOINHA 38%|Carga~72%;VRAM~46%;Potência~61%
topprocs|list|Uso de CPU|PROCESSOS EM DESTAQUE|Renderizador~23%;Navegador~12%;Editor~5%
processes|list|24 processos|ORDENADO POR CPU|Renderizador~23% · 1,4 GB;Navegador~12% · 3,2 GB;Editor~5% · 980 MB;Tokibi~2% · 160 MB
media|media|Luzes da enseada|NORA RIO · TOCANDO AGORA|01:42~03:48;Anterior;Pausar;Próxima
lyrics|lyrics|A maré devolve a luz|LUZES DA ENSEADA|Quando a noite encontra o cais;E o céu aprende a respirar
volume|faders|68%|VOLUME DO PC|Saída principal~68%
spectrum|wave|Espectro|SAÍDA ESTÉREO|60 Hz;1 kHz;16 kHz
shortcuts|grid|Atalhos do PC|PÁGINA PRINCIPAL|Editor;Navegador;Terminal;Música;Captura;Projetos
button|control|Abrir projetos|ATALHO DO PC|Abrir
trackpad|trackpad|Área de toque|CURSOR DO COMPUTADOR|Clique esquerdo;Clique direito
docker|list|3 containers|2 EM EXECUÇÃO|tokibi-web~Ativo · 4% CPU;tokibi-db~Ativo · 2% CPU;cache-dev~Parado
discord|list|Sala de voz|CANAL · BANCADA|Lia~Falando;Nora~Online;Caio~Mudo
steam|list|3 amigos online|LISTA DE AMIGOS|Lia~Jogando;Nora~Online;Caio~Ausente
steam-activity|list|Atividade recente|AMIGOS DO STEAM|Lia começou a jogar~Agora;Nora ficou online~12 min;Caio saiu~28 min
steam-playing|media|Órbita distante|STEAM · EM JOGO|00:48~12h totais;Abrir Steam
steam-library|grid|Biblioteca Steam|INSTALADOS · 4|Órbita distante;Entre ilhas;Rastro Lunar;Cidade Submersa
apps|grid|Aplicativos|BUSCA RÁPIDA|Editor;Terminal;Fotos;Notas;Calendário;Música
obs|obs|Tela + Câmera|CENA ATUAL|Gravar;Transmitir;Cenas
app-console|grid|Mesa de edição|APP EM PRIMEIRO PLANO|Cortar;Separar;Desfazer;Ajustar;Exportar;Reproduzir
dictate|wave|Ouvindo…|DITADO PT-BR|Pausar microfone
command|note|Concluído em 84 ms|TAREFA CADASTRADA|Última execução · 14:32
batteries|meters|Dispositivos|3 CONECTADOS|Fones~78%;Mouse~62%;Teclado~92%
onair|signal|No ar|MICROFONE EM USO|Câmera~Inativa;OBS~Gravando
rules|check|Automações|2 REGRAS ATIVAS|Foco → Silenciar~✓;Noite → Baixar brilho~✓;Reunião → Perfil
chargecare|ring|71%|DENTRO DA FAIXA|Faixa de cuidado~40–80%
html|chart|192 pontos|PAINEL PERSONALIZADO|Leitura de exemplo
ha|grid|Casa|CÔMODOS E CENAS|Luz da mesa;Sala;Temperatura~24°;Modo noite
push|chart|48,2%|UMIDADE DO ESTÚDIO|Recebido às 14:32
inbox|list|Caixa de entrada|3 NOTIFICAÇÕES|Backup finalizado~Agora;Render concluído~18 min;Revisão pendente~1 h
feeds|list|Manchetes|FEEDS FAVORITOS|Design de interfaces densas~Design;Uma noite no observatório~Ciência;O retorno dos teclados pequenos~Tecnologia
hackernews|list|Em destaque|HACKER NEWS|A web pode ser menor~328 pts;Um relógio em CSS~162 pts;Armazenamento local~97 pts
exchange|chart|R$ 6,12|CÂMBIO · EUR / BRL|+0,42% hoje
crypto|chart|US$ 68.240|MERCADO · BTC|+2,31% em 24 h
image|image|Horizonte|IMAGEM REMOTA|14:32 · Amostra
camera|camera|Entrada|CÂMERA IP · 14:32|Sinal de exemplo
quotas|quotas|Uso por provedor|JANELA DE SESSÃO|Codex~62%;Claude~38%;Gemini~24%
codexbar|quotas|Codex CLI|LIMITES POR JANELA|5 horas~48%;Semanal~26%
quotaring|ring|62%|CODEX · JANELA DE 5 H|Renova em 2h 36m
sessions|list|3 sessões|AGENTES LOCAIS|Codex · Tokibi~Trabalhando;Claude · Docs~Esperando;Cursor · Site~Ociosa
github|list|Fila de revisão|REPOSITÓRIO TOKIBI|Mapa de widgets~CI passou;Ajustar grade~Em revisão;Atualizar catálogo~CI rodando
stack|stack|Painel da tarde|CARTÃO 1 DE 3|Clima~24°;Foco~24:36;Agenda~15:00
pagebuttons|grid|Páginas do painel|HOME ATIVA|Home~Ativa;Foco;Estúdio
audio-mixer|faders|Mixer de aplicativos|SAÍDA DO COMPUTADOR|Música~74%;Voz~60%;Jogo~45%;Sistema~28%
app-volume|faders|72%|APP · MÚSICA|Música~72%
device-volume|faders|54%|SAÍDA · FONES|Fones USB~54%
audio-balance|faders|Centro|BALANÇO ESTÉREO|Esquerdo~55%;Direito~55%
audio-meter|wave|−12 dB|PICO · ESTÉREO|L;R
panic-mute|control|Silenciar tudo|SAÍDAS E MICROFONES|Silenciar
microphone|faders|Ganho do microfone|ENTRADA USB · ATIVO|Entrada~63%
audio-inputs|list|Entradas|ESCOLHA O MICROFONE|Microfone USB~Selecionado;Headset~Disponível;Webcam~Disponível
audio-outputs|list|Saídas|ESCOLHA O DISPOSITIVO|Fones USB~Selecionado;Monitores~Disponível;HDMI~Disponível
push-to-talk|control|Aperte para falar|MICROFONE EM ESPERA|Segure para falar
audio-profiles|grid|Perfis de áudio|PERFIL ATUAL · ESTÚDIO|Estúdio~Ativo;Reunião;Jogo;Silêncio
audio-ducking|meters|−18 dB|REDUÇÃO DURANTE A FALA|Volume normal~78%;Com microfone ativo~34%
media-sources|list|Fontes de mídia|SPOTIFY SELECIONADO|Spotify~Ativo;Plex~Disponível;Navegador~Disponível
media-remote|media|Ao pé do farol|PLAYER SELECIONADO|02:13~05:26;Anterior;Pausar;Próxima
media-seek|faders|02:13 / 05:26|POSIÇÃO DA FAIXA|Ao pé do farol~41%
media-modes|grid|Reprodução|MODO DO PLAYER|Aleatório~Ligado;Repetir~Fila
media-sleep|timer|12:04|MÚSICA PARA DORMIR|15 min;30 min;Cancelar
brightness|faders|64%|BRILHO DA TELA|Tela principal~64%;Tela lateral~42%
power-plans|list|Energia|PLANO DO COMPUTADOR|Equilibrado~Ativo;Economia~Disponível;Desempenho~Disponível
desktops|grid|Áreas de trabalho|ÁREA 2 DE 4|Pesquisa;Estúdio~Ativa;Comunicação;Foco
system-keys|grid|Estação principal|BLOQUEIO E TELAS|Bloquear sessão;Apagar telas
power-controls|grid|Ações de energia|SEGURE PARA CONFIRMAR|Suspender;Reiniciar;Desligar
pc-listen|wave|Ouvindo o PC|ÁUDIO REMOTO|Pausar reprodução
app-dock|grid|Dock de aplicativos|ATALHOS FIXADOS|Editor;Terminal;Projetos;Navegador;Música;Notas
hotkeys|grid|Atalhos de teclado|EDITOR|Cortar~Ctrl+X;Copiar~Ctrl+C;Colar~Ctrl+V;Desfazer~Ctrl+Z
macro-pad|grid|Macros|BANCADA CRIATIVA|Exportar;Montar cena;Capturar;Organizar
window-layouts|grid|Layouts de janela|MONITOR PRINCIPAL|Lado a lado;Duas linhas;Foco central;Tela cheia
project-launcher|list|Projetos fixados|INICIADORES|Tokibi Desktop~Editor;Estúdio~Pasta;Laboratório~Terminal
snippets|grid|Trechos salvos|COMUNICAÇÃO|Revisão;Status;Assinatura;Encerramento
presentation|control|6 / 14|APRESENTAÇÃO ATUAL|Anterior;Próximo
display-profiles|list|Perfis de tela|MODO ESTÚDIO ATIVO|Estúdio~Ativo;Apresentação~60 Hz;Jogo~144 Hz
focus-profile|grid|Perfis de foco|SESSÃO SEM DISTRAÇÕES|Criação~Ativo;Leitura;Estudo;Pausa
meeting-controls|grid|Reunião|CONTROLES RÁPIDOS|Microfone~Ligado;Câmera~Desligada;Compartilhar;Sair
discord-controls|grid|Canal de voz|DISCORD · BANCADA|Silenciar;Ensurdecer;Sair
meeting-profile|list|Perfis de reunião|ESTÚDIO ATIVO|Estúdio~Ativo;Entrevista~Disponível;Apresentação~Disponível
task-runner|list|Build e testes|PROJETO TOKIBI|Build UI~Sucesso;Testes unitários~42 / 42;Verificar tipos~Na fila
dev-servers|list|Servidores locais|2 CONFIGURADOS|Frontend~Ativo;Documentação~Parado
services|list|Serviços|SISTEMA · BANCADA|Sincronização~Ativo;Indexador~Ativo;Fila de render~Pausado
workflow-runner|list|Workflows do GitHub|REPOSITÓRIO TOKIBI|Checks~Sucesso;Build Windows~Em execução;Prévia~Disponível
script-pad|grid|Scripts cadastrados|ROTINAS LOCAIS|Gerar relatório;Arquivar;Inventário;Recarregar
soundboard|grid|Mesa de efeitos|SAÍDA · ESTÚDIO|Aplausos;Vinheta;Transição;Sinal
radio|media|Estação Neblina|RÁDIO · AO VIVO|Ao vivo~Sintonizado;Pausar;Próxima
playlists|grid|Playlists do Spotify|COLEÇÕES FIXADAS|Foco na madrugada;Café e synth;Trabalho profundo;Fim de tarde
audio-routing|list|Roteamento|APLICATIVOS E SAÍDAS|Música~Fones;Voz~Headset;Jogo~Monitores
external-mixer|faders|Mixer externo|4 CANAIS|Voz~81%;Música~52%;Aux~41%;Master~73%
midi-pad|grid|Pad MIDI|CANAL 01|C3;D3;E3;F3;G3;A3;B3;C4
osc-pad|grid|Pad OSC|DESTINO · ESTÚDIO|Luz;Cena;Corte;Projeção
meeting-status|signal|Em reunião|12:38 DECORRIDOS|Microfone~Ativo;Câmera~Desligada;Captura~Parada
obs-mixer|faders|Mixer de entradas|OBS STUDIO|Microfone~78%;Desktop~52%;Trilha~27%
obs-scenes|grid|Cenas|OBS STUDIO|Tela + Câmera~Ativa;Conversando;Intervalo;Encerramento
obs-sources|check|Fontes|CENA · TELA + CÂMERA|Captura de tela~✓;Webcam~✓;Vinheta;Legenda~✓
obs-recording|timer|00:14:32|OBS · EM GRAVAÇÃO|Pausar;Parar;Transmitir
obs-replay|timer|00:30|OBS · BUFFER ATIVO|Salvar replay;Parar
obs-transition|grid|Transição|DURAÇÃO · 300 MS|Dissolver~Ativa;Corte;Deslizar;Escurecer
obs-camera|control|Câmera virtual|OBS · DESLIGADA|Ativar câmera
media-queue|list|Fila Spotify|PRÓXIMAS FAIXAS|Luzes da enseada~Tocando;Estação vazia~03:48;Pelo nevoeiro~04:12
plex-queue|list|Fila Plex|MÚSICA LOCAL|Plano aberto~Tocando;Rota do norte~05:32;Margem quieta~04:08
plex-playlists|grid|Playlists do Plex|BIBLIOTECA LOCAL|Madrugada;A caminho;Instrumental;Domingo
media-favorites|control|Luzes da enseada|NORA RIO · SPOTIFY|Salvar faixa
meeting-timer|timer|01:02:38|REUNIÃO · 2 MIN EXTRAS|Pausar;Recomeçar
`.trim();
