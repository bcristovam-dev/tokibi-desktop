#pragma once

#include <cstdint>

/// Um cartão do resumo USB, reduzido a texto local de largura limitada.
struct DockCard {
    char label[25];
    char value[49];
};

/// Lado da capa do álbum recebida do PC (pacote 0x08), em pixels.
constexpr int kDockCoverEdge = 112;

/// Linha de lista de um cartão: discos, sessões, cotas, horas da previsão.
struct DockRow {
    char label[33];
    int16_t value;
    char text[17];
    uint8_t flags;  ///< Barras: bit 0 = ícone silencia, bit 1 = silenciada, bit 2 = sem toque. Calendário: bit 0 = semana na segunda.
};

/// Um bloco do layout próprio da placa: lugar na grade 4×3 e o que desenhar.
struct DockBoardCard {
    uint8_t col;      ///< Coluna de 0 a 3.
    uint8_t row;      ///< Linha de 0 a 2.
    uint8_t w;        ///< Largura em colunas.
    uint8_t h;        ///< Altura em linhas.
    int8_t percent;   ///< 0 a 100 para anel ou barra; -1 quando não se aplica.
    bool live;        ///< Anima o ícone (tocando, jogando, agentes trabalhando...).
    bool muted;       ///< Som do PC silenciado (cartões de música e volume).
    char kind[10];    ///< Família do cartão ("media", "chart", "calendar"...).
    char icon[14];    ///< Nome do desenho ("partly_cloudy", "cpu", "eq"...).
    char label[41];   ///< Os textos abaixo são UTF-8 com acentos (Latin-1).
    char value[65];
    char sub[57];
    char extra[41];
    uint32_t accent;  ///< Cor de destaque 0xRRGGBB; 0 = a cor padrão da família.
    uint32_t art;     ///< Capa da faixa (0 = sem capa).
    uint32_t pos;     ///< Posição da mídia em segundos.
    uint32_t dur;     ///< Duração da mídia em segundos (0 = desconhecida).
    uint8_t row_count;
    DockRow rows[8];  ///< Linhas de lista ou, no cartão de atalhos, as teclas (nome, ligada, cor).
    uint8_t sample_count;
    uint8_t samples[24];  ///< Histórico de 0 a 100, do mais antigo ao mais novo.
};

/// Último resumo TKB1 aceito. A tarefa USB publica uma cópia integral por vez.
struct DockSnapshot {
    uint32_t sequence;  ///< Contador de recepções válidas desde o boot.
    int64_t received_us; ///< Instante monotônico em microssegundos.
    char page[37];
    char page_icon[12];  ///< Nome do ícone desenhado ao lado do título ("game", "home"...); vazio = sem ícone.
    char clock[6];       ///< Hora do PC no envio, em HH:MM.
    uint8_t cpu;
    uint8_t memory;
    uint8_t outfit;      ///< Índice de 0 a 3 da paleta Tokibi.
    uint8_t count;       ///< Número de cartões válidos, de 0 a 6.
    DockCard cards[6];
    bool has_board;      ///< O PC manda as páginas próprias da placa (mesmo vazias).
    uint8_t board_count; ///< Blocos da página da placa, de 0 a 12.
    uint8_t page_index;  ///< Posição da página entre as visíveis, para os pontos do cabeçalho.
    uint8_t page_count;
    DockBoardCard board[12];
};

/// Pedido de permissão de um agente (Claude Code, Codex) aguardando resposta neste deck.
struct PermRequest {
    uint64_t id;          ///< Identificador do pedido, devolvido na resposta.
    int64_t deadline_us;  ///< Instante monotônico em que o PC desiste e volta ao diálogo normal.
    char provider[13];
    char project[25];
    char tool[21];
    char summary[111];    ///< Comando ou arquivo, já sem segredos pelo PC.
};

/// Por que o PC encerrou um pedido que o deck ainda mostrava (o deck não o respondeu).
enum class PermNotice : uint8_t {
    None,
    ResolvedPc,  ///< O usuário respondeu no PC (ou o agente seguiu sem precisar do deck).
    Expired,     ///< O prazo acabou; o CLI voltou ao diálogo normal no PC.
    Cancelled,   ///< O PC cancelou por outro motivo (deck desligado, link caiu).
};

/// Fila de pedidos em espera, do mais antigo ao mais novo. A tarefa USB publica uma cópia integral por vez.
struct PermState {
    uint32_t revision;    ///< Aumenta a cada mudança, para a tela saber quando redesenhar.
    uint8_t count;        ///< Pedidos válidos, de 0 a 6.
    PermRequest items[6];
    uint32_t notice_seq;  ///< Aumenta quando o PC encerra um pedido sem resposta do deck (0 = nunca houve).
    PermNotice notice_kind;  ///< Motivo do último encerramento sem resposta do deck.
    char notice_project[25];
    char notice_tool[21];
};

/// Um agente (sessão de Claude Code, Codex...) mostrado como Diabrete na Enseada.
struct DeckAgent {
    char name[15];       ///< Nome do projeto, só ASCII.
    char status[6];      ///< "wait", "error", "done", "work" ou "idle".
    char pose[7];        ///< Pose do Diabrete: "wait", "bash", "think", "idle", "party"...
    char doing[24];      ///< Texto curto do que faz agora.
    char provider[13];   ///< "claude", "codex"...
    uint8_t level;       ///< Nível do Diabrete (define porte, chapéu e cor).
    uint16_t minutes;    ///< Minutos desde que a sessão apareceu.
};

/// Quadro de agentes enviado pelo PC (pacote 0x06), do mais urgente ao mais calmo.
struct AgentsState {
    uint32_t revision;   ///< Aumenta só quando o conteúdo muda, para a tela saber quando redesenhar.
    uint8_t count;       ///< Agentes válidos, de 0 a 12.
    uint8_t waiting;     ///< Quantos esperam resposta.
    uint8_t running;     ///< Quantos estão trabalhando.
    DeckAgent agents[12];
};

/// Estado do pet calculado pelo PC (pacote 0x07); a placa só mostra.
struct PetState {
    uint32_t revision;   ///< Aumenta só quando o conteúdo muda.
    uint32_t tokens;     ///< Tokens acumulados (define nível e forma).
    uint16_t coins;
    uint8_t hearts;      ///< 0 a 4.
    uint8_t joy;         ///< 0 a 100.
    uint8_t energy;      ///< 0 a 100.
    uint8_t ai;          ///< 0 calmo, 1 trabalhando, 2 esperando você, 3 erro.
    uint8_t scene;       ///< 0 luar, 1 entardecer, 2 alvorada.
    uint8_t sleep;       ///< 1 dormindo.
};

/// Indica a disponibilidade local do transporte, independentemente do último envio.
enum class DockReceiverState : uint8_t { Starting, Ready, Unavailable };

/// Inicia o receptor USB em tarefa própria. Falha preserva o uso local do Hub.
void start_dock_receiver();

/// Consulta a disponibilidade sem bloquear a tarefa de renderização.
DockReceiverState dock_receiver_state();

/// Copia o resumo mais recente sem aguardar USB.
/// @param[out] snapshot Objeto mutável do chamador preenchido no sucesso.
/// @return Verdadeiro quando há um resumo completo disponível.
bool latest_dock_snapshot(DockSnapshot &snapshot);

/// Copia a capa do álbum quando chegou uma diferente da que o chamador já tem.
/// @param[in,out] version Versão que o chamador tem; atualizada quando há capa nova.
/// @param[out] id Identificador da capa, igual ao campo `art` do cartão de mídia.
/// @param[out] pixels Buffer de `kDockCoverEdge²` posições RGB565.
/// @return Verdadeiro quando `pixels` recebeu uma capa nova.
bool latest_dock_cover(uint32_t &version, uint32_t &id, uint16_t *pixels);

/// Copia a fila de pedidos de permissão sem aguardar USB.
/// @param[out] state Objeto mutável do chamador preenchido no sucesso.
/// @return Verdadeiro quando o PC já enviou pelo menos uma atualização da fila.
bool latest_permission_state(PermState &state);

/// Copia o quadro de agentes sem aguardar USB.
/// @param[out] state Objeto mutável do chamador preenchido no sucesso.
/// @return Verdadeiro quando o PC já enviou pelo menos um quadro.
bool latest_agents_state(AgentsState &state);

/// Envia ao PC a decisão do usuário (pacote TKB1 tipo 0x10 pela mesma porta USB).
/// @param[in] id Identificador do pedido recebido.
/// @param[in] allow Verdadeiro para permitir uma vez, falso para negar.
/// @return Verdadeiro quando os bytes foram aceitos pelo driver USB.
bool dock_send_permission_answer(uint64_t id, bool allow);

/// Envia ao PC um toque em um cartão da placa (pacote TKB1 tipo 0x12).
/// @param[in] json Ação em JSON curto, como {"a":"play"}; o PC só aceita uma lista fechada.
/// @return Verdadeiro quando os bytes foram aceitos pelo driver USB.
bool dock_send_board_action(const char *json);

/// Copia o estado do pet sem aguardar USB.
/// @param[out] state Objeto mutável do chamador preenchido no sucesso.
/// @return Verdadeiro quando o PC enviou um estado nos últimos ~15 s (depois disso o PC sumiu).
bool latest_pet_state(PetState &state);

/// Envia ao PC o toque do usuário no pet (pacote TKB1 tipo 0x11).
/// @param[in] command "feed", "play", "sleep", "wake", "pet" ou "game" (fim do Brincar).
/// @param[in] arg Argumento opcional (índice da comida em "feed", pontos em "game"); negativo = sem argumento.
/// @return Verdadeiro quando os bytes foram aceitos pelo driver USB.
bool dock_send_pet_command(const char *command, int arg = -1);

/// Avisa o PC do estado da Succubus da placa (pacote 0x11 "hello"), sem bloquear. O app mantém a de mais XP.
bool dock_send_pet_hello(uint32_t tokens, uint8_t hearts, uint8_t joy, uint8_t energy, uint16_t coins, bool sleep);
