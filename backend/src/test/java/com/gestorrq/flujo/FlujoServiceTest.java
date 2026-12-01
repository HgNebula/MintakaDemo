package com.gestorrq.flujo;

import com.gestorrq.comun.NegocioException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FlujoServiceTest {

    private TransicionRepository transiciones;
    private FlujoService servicio;
    private Estado pendiente;
    private Estado calidad;
    private Estado terminado;

    @BeforeEach
    void preparar() {
        transiciones = mock(TransicionRepository.class);
        servicio = new FlujoService(mock(EstadoRepository.class), transiciones);
        pendiente = estado(1, "Pendiente");
        calidad = estado(2, "Calidad");
        terminado = estado(3, "Terminado");
    }

    @Test
    void permiteTransicionConfiguradaParaElRol() {
        when(transiciones.existePermiso(eq(1), eq(2), any())).thenReturn(true);
        assertDoesNotThrow(() -> servicio.validarTransicion(pendiente, calidad, Set.of("DESARROLLADOR")));
    }

    @Test
    void noPermiteSaltarseCalidad() {
        when(transiciones.existePermiso(eq(1), eq(3), any())).thenReturn(false);
        var e = assertThrows(NegocioException.class,
            () -> servicio.validarTransicion(pendiente, terminado, Set.of("ADMIN", "QA")));
        assertEquals("TRANSICION_NO_PERMITIDA", e.getCodigo());
    }

    @Test
    void rechazaCambiarAlMismoEstado() {
        var e = assertThrows(NegocioException.class,
            () -> servicio.validarTransicion(calidad, calidad, Set.of("ADMIN")));
        assertEquals("MISMO_ESTADO", e.getCodigo());
    }

    private static Estado estado(int id, String nombre) {
        Estado e = new Estado();
        e.setId(id);
        e.setNombre(nombre);
        e.setCodigo(nombre.toUpperCase());
        return e;
    }
}
