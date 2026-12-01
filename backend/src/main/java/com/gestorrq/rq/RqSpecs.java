package com.gestorrq.rq;

import com.gestorrq.rq.RqDtos.FiltroRq;
import com.gestorrq.catalogo.Herramienta;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Construye el WHERE dinámico de la grilla a partir de los filtros. */
final class RqSpecs {
    private RqSpecs() {}

    static Specification<Requerimiento> de(FiltroRq f) {
        return (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.isNull(root.get("eliminadoEn")));

            if (f.q() != null && !f.q().isBlank()) {
                String like = "%" + escapar(f.q().trim().toLowerCase()) + "%";
                p.add(cb.or(
                    cb.like(cb.lower(root.get("codigo")), like, '\\'),
                    cb.like(cb.lower(root.get("titulo")), like, '\\')));
            }
            if (hay(f.clienteIds())) p.add(root.get("cliente").get("id").in(f.clienteIds()));
            if (hay(f.herramientaIds())) {
                Subquery<Long> sqh = query.subquery(Long.class);
                Root<Requerimiento> rr = sqh.correlate(root);
                Join<Requerimiento, Herramienta> hj = rr.join("herramientas");
                sqh.select(rr.get("id")).where(hj.get("id").in(f.herramientaIds()));
                p.add(cb.exists(sqh));
            }
            if (hay(f.estadoIds())) p.add(root.get("estadoActual").get("id").in(f.estadoIds()));
            if (f.desde() != null) p.add(cb.greaterThanOrEqualTo(root.get("fechaInicio"), f.desde()));
            if (f.hasta() != null) p.add(cb.lessThanOrEqualTo(root.get("fechaInicio"), f.hasta()));

            if (f.sinFecha()) p.add(cb.isNull(root.get("fechaInicio")));
            if (f.ventanaDesde() != null && f.ventanaHasta() != null) {
                // Período [inicio, fin] que toca la ventana. Sin fin = en curso: llega hasta hoy.
                p.add(cb.isNotNull(root.get("fechaInicio")));
                p.add(cb.lessThanOrEqualTo(root.get("fechaInicio"), f.ventanaHasta()));
                boolean hoyEnVentana = !LocalDate.now().isBefore(f.ventanaDesde());
                Predicate abierto = cb.and(cb.isNull(root.get("fechaFin")),
                    hoyEnVentana ? cb.conjunction() : cb.greaterThanOrEqualTo(root.get("fechaInicio"), f.ventanaDesde()));
                p.add(cb.or(cb.greaterThanOrEqualTo(root.get("fechaFin"), f.ventanaDesde()), abierto));
            }

            if (f.responsableId() != null) {
                Subquery<Long> sq = query.subquery(Long.class);
                Root<RqResponsable> r = sq.from(RqResponsable.class);
                sq.select(r.get("rqId")).where(
                    cb.equal(r.get("rqId"), root.get("id")),
                    cb.equal(r.get("usuarioId"), f.responsableId()));
                p.add(cb.exists(sq));
            }
            return cb.and(p.toArray(new Predicate[0]));
        };
    }

    static Specification<Requerimiento> conEstado(FiltroRq f, Integer estadoId) {
        return de(f).and((root, query, cb) -> cb.equal(root.get("estadoActual").get("id"), estadoId));
    }

    private static boolean hay(List<?> l) {
        return l != null && !l.isEmpty();
    }

    private static String escapar(String s) {
        return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
