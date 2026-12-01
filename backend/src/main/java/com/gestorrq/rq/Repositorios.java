package com.gestorrq.rq;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Repositorios del módulo RQ agrupados (son interfaces mínimas). */
public final class Repositorios {
    private Repositorios() {}

    public interface RequerimientoRepository extends JpaRepository<Requerimiento, Long>, JpaSpecificationExecutor<Requerimiento> {

        @Override
        @EntityGraph(attributePaths = {"cliente", "estadoActual"})
        Page<Requerimiento> findAll(Specification<Requerimiento> spec, Pageable pageable);

        @Query("""
            select r from Requerimiento r
            left join fetch r.cliente join fetch r.estadoActual join fetch r.creadoPor
            where r.id = :id and r.eliminadoEn is null
            """)
        Optional<Requerimiento> buscarActivo(@Param("id") Long id);

        /**
         * Bloquea la fila del RQ (SELECT ... FOR UPDATE) al empezar una modificación. Sin esto, dos cambios simultáneos al
         * mismo RQ (p. ej. dos personas arrastrando la misma tarjeta) se bloquean entre sí en MySQL (deadlock → error 500).
         * Con el bloqueo se atienden de a uno y el segundo recibe un 409 por versión desfasada. Sin joins a propósito:
         * así solo se bloquea esta fila y no los clientes/estados compartidos.
         */
        @Lock(LockModeType.PESSIMISTIC_WRITE)
        @Query("select r from Requerimiento r where r.id = :id and r.eliminadoEn is null")
        Optional<Requerimiento> buscarParaEscribir(@Param("id") Long id);

        @Query("select r from Requerimiento r join fetch r.estadoActual where r.eliminadoEn is not null order by r.eliminadoEn desc")
        List<Requerimiento> eliminados();

        boolean existsByCodigo(String codigo);
    }

    public interface ContenidoRepository extends JpaRepository<RqContenido, Long> {
        /** Solo id + extracto: evita cargar el JSON completo de cada RQ en los listados. */
        @Query("select c.rqId, c.resumenTexto from RqContenido c where c.rqId in :ids")
        List<Object[]> extractos(@Param("ids") Collection<Long> ids);
    }

    public interface ComentarioRepository extends JpaRepository<RqComentario, Long> {
        List<RqComentario> findByRqIdAndEliminadoEnIsNullOrderByCreadoEnAsc(Long rqId);

        Optional<RqComentario> findByIdAndEliminadoEnIsNull(Long id);

        @Query("select c.rqId, count(c) from RqComentario c where c.rqId in :ids and c.eliminadoEn is null group by c.rqId")
        List<Object[]> contarPorRq(@Param("ids") Collection<Long> ids);
    }

    public interface ChecklistRepository extends JpaRepository<RqChecklistItem, Long> {
        List<RqChecklistItem> findByRqIdOrderByOrdenAscIdAsc(Long rqId);

        @Query("select coalesce(max(c.orden), 0) from RqChecklistItem c where c.rqId = :rqId")
        int maxOrden(@Param("rqId") Long rqId);

        /** [rqId, total, hechos] */
        @Query("select c.rqId, count(c), sum(case when c.hecho = true then 1 else 0 end) from RqChecklistItem c where c.rqId in :ids group by c.rqId")
        List<Object[]> contarPorRq(@Param("ids") Collection<Long> ids);
    }

    public interface ResponsableRepository extends JpaRepository<RqResponsable, RqResponsable.Pk> {

        @Query("select r from RqResponsable r join fetch r.usuario where r.rqId in :ids order by r.creadoEn")
        List<RqResponsable> buscarPorRqs(@Param("ids") Collection<Long> ids);
    }

    public interface HistorialEstadoRepository extends JpaRepository<RqHistorialEstado, Long> {
        List<RqHistorialEstado> findByRqIdOrderByCreadoEnDescIdDesc(Long rqId);
    }

    public interface HistorialCambioRepository extends JpaRepository<RqHistorialCambio, Long> {
        List<RqHistorialCambio> findByRqIdOrderByCreadoEnDescIdDesc(Long rqId);
    }

    public interface ContadorRepository extends JpaRepository<Contador, String> {
        @Lock(LockModeType.PESSIMISTIC_WRITE)
        @Query("select c from Contador c where c.nombre = :nombre")
        Optional<Contador> bloquear(@Param("nombre") String nombre);
    }
}
