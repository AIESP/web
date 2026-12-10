set(sources "protocol.c" "link.c")
set(dependencies esp_driver_uart esp_timer esp_hw_support)

if(IDF_TARGET STREQUAL "esp32s3")
    list(APPEND sources "head.c" "head-display.c")
    list(APPEND dependencies driver esp_driver_gpio esp_driver_spi)
elseif(IDF_TARGET STREQUAL "esp32")
    list(APPEND sources "chassis.c" "actuators.c")
    list(APPEND dependencies driver)
else()
    message(FATAL_ERROR "Stackoma V6 supports the CoreS3 (esp32s3) and Core2 v1.1 (esp32).")
endif()

if(NOT CONFIG_STACKOMA_SIMULATOR)
    list(APPEND dependencies esp_event esp_netif esp_wifi nvs_flash)
endif()

idf_component_register(SRCS ${sources} INCLUDE_DIRS "." PRIV_REQUIRES ${dependencies})
