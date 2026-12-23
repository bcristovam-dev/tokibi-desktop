#pragma once
#include <cstdlib>
#define MALLOC_CAP_SPIRAM 0
inline void *heap_caps_malloc(size_t size, unsigned) { return std::malloc(size); }
inline void heap_caps_free(void *memory) { std::free(memory); }
