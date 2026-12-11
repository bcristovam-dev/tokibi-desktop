#pragma once
#include "FreeRTOS.h"
inline BaseType_t xTaskCreatePinnedToCore(void (*)(void*), const char*, uint32_t, void*, int, void*, int){ return 1; }
inline void vTaskDelay(TickType_t){}
inline void vTaskDelete(void*){}
