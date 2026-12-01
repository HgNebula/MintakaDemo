package com.gestorrq.flujo;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface TransicionRepository extends JpaRepository<TransicionPermitida, Integer> {

    @Query("""
        select count(t) > 0 from TransicionPermitida t
        where t.origen.id = :origen and t.destino.id = :destino and t.rol.codigo in :roles
        """)
    boolean existePermiso(@Param("origen") Integer origen, @Param("destino") Integer destino,
                          @Param("roles") Collection<String> roles);

    @Query("select t from TransicionPermitida t join fetch t.rol join fetch t.origen join fetch t.destino")
    List<TransicionPermitida> findAllConRol();
}
