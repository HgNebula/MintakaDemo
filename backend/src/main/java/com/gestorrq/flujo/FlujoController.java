package com.gestorrq.flujo;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/flujo")
public class FlujoController {

    private final FlujoService servicio;

    public FlujoController(FlujoService servicio) {
        this.servicio = servicio;
    }

    /** Estados y matriz de transiciones; el frontend la usa para mostrar solo destinos válidos. */
    @GetMapping
    public FlujoService.FlujoDto flujo() {
        return servicio.flujo();
    }
}
