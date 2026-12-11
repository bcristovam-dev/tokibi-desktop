#pragma once
#include <cstddef>
#include <cstdint>
#include "../freertos/FreeRTOS.h"
struct usb_serial_jtag_driver_config_t { uint32_t tx_buffer_size; uint32_t rx_buffer_size; };
int usb_serial_jtag_write_bytes(const void *src, size_t size, TickType_t ticks);
int usb_serial_jtag_read_bytes(void *dst, uint32_t size, TickType_t ticks);
int usb_serial_jtag_driver_install(usb_serial_jtag_driver_config_t *);
