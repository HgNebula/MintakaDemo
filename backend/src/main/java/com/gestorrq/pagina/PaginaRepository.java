package com.gestorrq.pagina;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PaginaRepository extends JpaRepository<Pagina, Long> {

    Optional<Pagina> findByIdAndEliminadoEnIsNull(Long id);

    List<Pagina> findByRqIdAndEliminadoEnIsNullOrderByActualizadoEnDesc(Long rqId);

    List<Pagina> findByAmbitoAndPropietarioIdAndEliminadoEnIsNullOrderByActualizadoEnDesc(Pagina.Ambito ambito, Long propietarioId);

    List<Pagina> findByAmbitoAndEliminadoEnIsNullOrderByActualizadoEnDesc(Pagina.Ambito ambito);

    long countByRqIdAndEliminadoEnIsNull(Long rqId);

    @Query("""
        select p from Pagina p
        where p.eliminadoEn is null and p.ambito = com.gestorrq.pagina.Pagina.Ambito.RQ
          and p.rqId in (select r.id from Requerimiento r where r.eliminadoEn is null)
        order by p.actualizadoEn desc
        """)
    List<Pagina> deRqsActivos(Pageable pageable);

    /** Búsqueda sobre todo lo que el usuario puede ver (sus privadas, las compartidas y las de RQs activos). */
    @Query("""
        select p from Pagina p
        where p.eliminadoEn is null
          and (lower(p.titulo) like :q or lower(coalesce(p.resumenTexto, '')) like :q)
          and (p.ambito = com.gestorrq.pagina.Pagina.Ambito.COMPARTIDA
               or (p.ambito = com.gestorrq.pagina.Pagina.Ambito.PRIVADA and p.propietarioId = :usuarioId)
               or (p.ambito = com.gestorrq.pagina.Pagina.Ambito.RQ
                   and p.rqId in (select r.id from Requerimiento r where r.eliminadoEn is null)))
        order by p.actualizadoEn desc
        """)
    List<Pagina> buscar(@Param("q") String q, @Param("usuarioId") Long usuarioId, Pageable pageable);
}
