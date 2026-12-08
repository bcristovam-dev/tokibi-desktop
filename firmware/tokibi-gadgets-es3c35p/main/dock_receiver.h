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
