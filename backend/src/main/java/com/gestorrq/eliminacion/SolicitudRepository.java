package com.gestorrq.eliminacion;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface SolicitudRepository extends JpaRepository<SolicitudEliminacion, Long> {

    List<SolicitudEliminacion> findByEstadoOrderByCreadoEnDesc(SolicitudEliminacion.Estado estado);

    List<SolicitudEliminacion> findTop50ByEstadoNotOrderByResueltoEnDesc(SolicitudEliminacion.Estado estado);

    boolean existsByRqIdAndEstado(Long rqId, SolicitudEliminacion.Estado estado);

    /** Si un admin elimina el RQ directamente, sus solicitudes pendientes quedan resueltas. */
    @Modifying
    @Query("update SolicitudEliminacion s set s.estado = com.gestorrq.eliminacion.SolicitudEliminacion.Estado.APROBADA, "
        + "s.resueltoPor = :admin, s.resueltoEn = :ahora, s.comentarioAdmin = 'RQ eliminado por un administrador' "
        + "where s.rqId = :rqId and s.estado = com.gestorrq.eliminacion.SolicitudEliminacion.Estado.PENDIENTE")
    int cerrarPendientes(@Param("rqId") Long rqId, @Param("admin") Long admin, @Param("ahora") Instant ahora);
}
