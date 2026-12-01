package com.gestorrq.comun;

import org.springframework.data.domain.Page;

import java.util.List;
import java.util.function.Function;

/** Envoltorio estable de paginación (no se serializa PageImpl directamente). */
public record PaginaDto<T>(List<T> contenido, int pagina, int tamano, long totalElementos, int totalPaginas) {

    public static <E, T> PaginaDto<T> de(Page<E> page, Function<E, T> mapa) {
        return new PaginaDto<>(page.getContent().stream().map(mapa).toList(),
            page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }
}
