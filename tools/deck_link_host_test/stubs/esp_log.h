#pragma once
#include <cstdio>
#define ESP_LOGI(tag, ...) do { std::printf("I %s: ", tag); std::printf(__VA_ARGS__); std::printf("\n"); } while (0)
#define ESP_LOGW(tag, ...) do { std::printf("W %s: ", tag); std::printf(__VA_ARGS__); std::printf("\n"); } while (0)
