package com.gestorrq.rq;

import com.gestorrq.comun.TextoPlano;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RqServiceTest {

    @Test
    void codigoCorrelativoTieneSieteDigitos() {
        assertEquals("RQEC0000160", RqService.formatoCodigo(160));
        assertEquals("RQEC0000001", RqService.formatoCodigo(1));
    }

    @Test
    void duracionEntreInicioYFin() {
        Requerimiento rq = new Requerimiento();
        rq.setFechaInicio(LocalDate.of(2026, 10, 1));
        rq.setFechaFin(LocalDate.of(2026, 10, 11));
        assertEquals(10L, rq.duracionDias());
    }

    @Test
    void duracionSinInicioEsNula() {
        assertNull(new Requerimiento().duracionDias());
    }

    @Test
    void duracionNuncaEsNegativaSiElInicioEsFuturo() {
        Requerimiento rq = new Requerimiento();
        rq.setFechaInicio(LocalDate.now().plusDays(5));
        assertEquals(0L, rq.duracionDias());
    }

    @Test
    void extractoUneBloquesYRecorta() {
        Map<String, Object> doc = Map.of("type", "doc", "content", List.of(
            Map.of("type", "heading", "content", List.of(Map.of("type", "text", "text", "Título"))),
            Map.of("type", "paragraph", "content", List.of(
                Map.of("type", "text", "text", "Ajustes de "),
                Map.of("type", "text", "text", "interfaz")))));
        assertEquals("Título Ajustes de interfaz", TextoPlano.extracto(doc, 100));
        String corto = TextoPlano.extracto(doc, 10);
        assertTrue(corto.length() <= 10 && corto.endsWith("…"), corto);
    }

    @Test
    void extractoDeDocumentoVacioEsNulo() {
        assertNull(TextoPlano.extracto(Map.of("type", "doc", "content", List.of()), 100));
        assertNull(TextoPlano.extracto(null, 100));
    }
}
