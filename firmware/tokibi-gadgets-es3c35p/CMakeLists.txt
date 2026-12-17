cmake_minimum_required(VERSION 3.16)

set(IDF_TARGET esp32s3 CACHE STRING "Alvo do firmware")
set(SDKCONFIG "${CMAKE_BINARY_DIR}/sdkconfig" CACHE FILEPATH "Configuração deste build")
option(TOKIBI_FULL_FRAME "Usar quadro completo como referência de desempenho" OFF)
option(TOKIBI_BOOT_ANIMATION "Exibir o boot do Tokibi ao iniciar" OFF)
option(TOKIBI_BOOT_SUCCUBUS "Selecionar o pacote local da Succubus para o boot animado" OFF)
option(TOKIBI_HUB "Abrir a interface dos módulos após o boot" OFF)
option(TOKIBI_DECK "Abrir o Deck de agentes (Enseada) no lugar do Hub; exige TOKIBI_HUB=ON" OFF)
if(TOKIBI_DECK AND NOT TOKIBI_HUB)
    message(FATAL_ERROR "O perfil TOKIBI_DECK deve usar TOKIBI_HUB=ON (receptor USB) e TOKIBI_BOOT_ANIMATION=ON.")
endif()
if(TOKIBI_HUB AND NOT TOKIBI_BOOT_ANIMATION)
    message(FATAL_ERROR "O perfil TOKIBI_HUB deve usar TOKIBI_BOOT_ANIMATION=ON.")
endif()
if(TOKIBI_BOOT_ANIMATION AND TOKIBI_FULL_FRAME)
    message(FATAL_ERROR "Use TOKIBI_FULL_FRAME=OFF com TOKIBI_BOOT_ANIMATION=ON.")
endif()
if(TOKIBI_BOOT_SUCCUBUS AND NOT TOKIBI_BOOT_ANIMATION)
    message(FATAL_ERROR "Use TOKIBI_BOOT_ANIMATION=ON com TOKIBI_BOOT_SUCCUBUS=ON.")
endif()

# Copia apenas o suporte da placa para o diretório do build. O pacote original
# fica fora da árvore de fontes compilada e pode conter espaços e acentos.
set(TOKIBI_VENDOR_BSP
    "${CMAKE_CURRENT_SOURCE_DIR}/../3.5inch ESP32-S3 Display/1-示例程序_Demo/ESP-IDF/3.5inch_ESP32-S3_LVGL/components/esp_bsp"
    CACHE PATH "Componente esp_bsp do pacote da ES3C35P")
if(NOT EXISTS "${TOKIBI_VENDOR_BSP}/bsp_display.c" OR NOT EXISTS "${TOKIBI_VENDOR_BSP}/bsp_touch.c")
    message(FATAL_ERROR "Informe TOKIBI_VENDOR_BSP com a pasta esp_bsp do exemplo ESP-IDF da ES3C35P.")
endif()
file(COPY "${TOKIBI_VENDOR_BSP}/" DESTINATION "${CMAKE_BINARY_DIR}/vendor/esp_bsp")
list(APPEND EXTRA_COMPONENT_DIRS "${CMAKE_BINARY_DIR}/vendor/esp_bsp")

set(COMPONENTS main)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(tokibi_gadgets_es3c35p)
