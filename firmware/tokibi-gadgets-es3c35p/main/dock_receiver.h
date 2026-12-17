#pragma once

#include <cstdint>

/// Um cartão do resumo USB, reduzido a texto local de largura limitada.
struct DockCard {
    char label[25];
    char value[49];
};

/// Último resumo TKB1 aceito. A tarefa USB publica uma cópia integral por vez.
struct DockSnapshot {
    uint32_t sequence;  ///< Contador de recepções válidas desde o boot.
    int64_t received_us; ///< Instante monotônico em microssegundos.
    char page[37];
    char clock[6];       ///< Hora do PC no envio, em HH:MM.
    uint8_t cpu;
    uint8_t memory;
    uint8_t outfit;      ///< Índice de 0 a 3 da paleta Tokibi.
    uint8_t count;       ///< Número de cartões válidos, de 0 a 6.
    DockCard cards[6];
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
