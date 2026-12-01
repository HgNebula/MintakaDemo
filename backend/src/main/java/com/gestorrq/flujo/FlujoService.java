package com.gestorrq.flujo;

import com.gestorrq.comun.NegocioException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** Reglas de la máquina de estados, leídas de la tabla transiciones_permitidas. */
@Service
public class FlujoService {

    public record EstadoDto(Integer id, String codigo, String nombre, int orden, String color, boolean esInicial, boolean esFinal) {
        static EstadoDto de(Estado e) {
            return new EstadoDto(e.getId(), e.getCodigo(), e.getNombre(), e.getOrden(), e.getColor(), e.isEsInicial(), e.isEsFinal());
        }
    }

    public record TransicionDto(Integer origenId, Integer destinoId, List<String> roles) {}

    public record FlujoDto(List<EstadoDto> estados, List<TransicionDto> transiciones) {}

    private final EstadoRepository estados;
    private final TransicionRepository transiciones;

    public FlujoService(EstadoRepository estados, TransicionRepository transiciones) {
        this.estados = estados;
        this.transiciones = transiciones;
    }

    @Transactional(readOnly = true)
    public FlujoDto flujo() {
        List<EstadoDto> lista = estados.findAllByOrderByOrdenAsc().stream().map(EstadoDto::de).toList();
        Map<String, TreeSet<String>> roles = new LinkedHashMap<>();
        Map<String, Integer[]> pares = new LinkedHashMap<>();
        for (TransicionPermitida t : transiciones.findAllConRol()) {
            String clave = t.getOrigen().getId() + ">" + t.getDestino().getId();
            roles.computeIfAbsent(clave, k -> new TreeSet<>()).add(t.getRol().getCodigo());
            pares.putIfAbsent(clave, new Integer[]{t.getOrigen().getId(), t.getDestino().getId()});
        }
        List<TransicionDto> trans = pares.entrySet().stream()
            .map(e -> new TransicionDto(e.getValue()[0], e.getValue()[1], List.copyOf(roles.get(e.getKey()))))
            .toList();
        return new FlujoDto(lista, trans);
    }

    @Transactional(readOnly = true)
    public Estado estadoInicial() {
        return estados.findFirstByEsInicialTrue()
            .orElseThrow(() -> new IllegalStateException("No hay un estado marcado como inicial"));
    }

    @Transactional(readOnly = true)
    public Estado estado(Integer id) {
        return estados.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Estado", id));
    }

    /** Lanza NegocioException si el cambio origen->destino no existe o ningún rol del usuario puede ejecutarlo. */
    @Transactional(readOnly = true)
    public void validarTransicion(Estado origen, Estado destino, Set<String> rolesUsuario) {
        if (Objects.equals(origen.getId(), destino.getId())) {
            throw NegocioException.invalido("MISMO_ESTADO", "El requerimiento ya está en el estado " + origen.getNombre());
        }
        if (!transiciones.existePermiso(origen.getId(), destino.getId(), rolesUsuario)) {
            throw NegocioException.invalido("TRANSICION_NO_PERMITIDA",
                "No se puede pasar de " + origen.getNombre() + " a " + destino.getNombre() + " con tu rol");
        }
    }
}
