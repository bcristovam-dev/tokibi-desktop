#!/usr/bin/env bash
# Teste de protocolo do deck, no PC (sem placa): pacotes TKB1 gerados em Rust -> dock_receiver.cpp real -> resposta lida em Rust.
# Requisitos: gcc/g++, rustc. O cJSON vem do ESP-IDF do próprio repositório.
set -euo pipefail
cd "$(dirname "$0")"
OUT=/tmp/tokibi_deck_link; mkdir -p "$OUT"; rm -f "$OUT/tx.bin"
CJSON=../../firmware/esp-idf-v5.4.5/components/json/cJSON
# gen.rs importa `crate::esp32_rgb565`: o stub abaixo reproduz só o que o módulo usa.
rustc --edition 2021 gen.rs -o "$OUT/gen" && "$OUT/gen"
gcc -c -O1 -I "$CJSON" "$CJSON/cJSON.c" -o "$OUT/cjson.o"
g++ -std=c++17 -Wall -I "$CJSON" -I stubs -I stubs/freertos -o "$OUT/host_test" host_test.cpp "$OUT/cjson.o"
"$OUT/host_test"
# Capa de 25 KB pela USB simulada, com o buffer do driver que descarta o excedente.
g++ -std=c++17 -O1 -I "$CJSON" -I stubs -I stubs/freertos -o "$OUT/cover_flow_test" cover_flow_test.cpp "$OUT/cjson.o"
"$OUT/cover_flow_test"
"$OUT/gen"
