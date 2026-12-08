set(sources graphics.cpp)
# O ESP-IDF resolve os requisitos antes de avaliar as opções de perfil.
# Bibliotecas sem chamadas no perfil escolhido não são usadas pela aplicação.
set(dependencies esp_bsp esp_timer esp_lcd esp_rom esp_driver_gpio esp_driver_usb_serial_jtag json vfs)
set(assets)
if(TOKIBI_BOOT_ANIMATION)
    list(APPEND sources boot_scene.cpp)
    list(APPEND assets tokibi_boot.tkb)
endif()
if(TOKIBI_HUB)
    list(APPEND sources hub_screen.cpp dock_receiver.cpp)
    list(APPEND assets hub_scene.rgb565 hub_idle.idx4)
endif()
idf_component_register(SRCS ${sources} INCLUDE_DIRS "." PRIV_REQUIRES ${dependencies} EMBED_FILES ${assets})
target_compile_definitions(${COMPONENT_LIB} PRIVATE
    TOKIBI_FULL_FRAME=$<BOOL:${TOKIBI_FULL_FRAME}>
    TOKIBI_BOOT_ANIMATION=$<BOOL:${TOKIBI_BOOT_ANIMATION}>
    TOKIBI_HUB=$<BOOL:${TOKIBI_HUB}>)
