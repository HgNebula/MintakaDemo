package com.gestorrq.adjunto;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface AdjuntoRepository extends JpaRepository<AdjuntoRq, Long> {
    List<AdjuntoRq> findByRqIdAndTipoAndEliminadoEnIsNullOrderByCreadoEnDesc(Long rqId, AdjuntoRq.Tipo tipo);

    Optional<AdjuntoRq> findByIdAndEliminadoEnIsNull(Long id);

    Optional<AdjuntoRq> findByClaveAlmacenamientoAndTipoAndEliminadoEnIsNull(String clave, AdjuntoRq.Tipo tipo);

    @Query("select a.rqId, count(a) from AdjuntoRq a where a.rqId in :ids and a.eliminadoEn is null and a.tipo = :tipo group by a.rqId")
    List<Object[]> contarPorRq(@Param("ids") Collection<Long> ids, @Param("tipo") AdjuntoRq.Tipo tipo);
}
