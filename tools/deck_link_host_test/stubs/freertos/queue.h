#pragma once
#include <cstdlib>
#include <cstring>
#include "FreeRTOS.h"
struct FakeQueue { size_t size; void *data; bool full; };
typedef FakeQueue *QueueHandle_t;
inline QueueHandle_t xQueueCreate(int, size_t size){ auto *q=new FakeQueue{size, std::malloc(size), false}; return q; }
inline BaseType_t xQueueOverwrite(QueueHandle_t q, const void *item){ std::memcpy(q->data,item,q->size); q->full=true; return 1; }
inline BaseType_t xQueuePeek(QueueHandle_t q, void *item, TickType_t){ if(!q->full) return 0; std::memcpy(item,q->data,q->size); return 1; }
inline void vQueueDelete(QueueHandle_t q){ std::free(q->data); delete q; }
