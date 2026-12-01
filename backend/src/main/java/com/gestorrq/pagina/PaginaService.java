package com.gestorrq.pagina;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.comun.TextoPlano;
import com.gestorrq.notificacion.NotificadorRq;
import com.gestorrq.pagina.Pagina.Ambito;
import com.gestorrq.rq.Repositorios.RequerimientoRepository;
import com.gestorrq.rq.Requerimiento;
import com.gestorrq.seguridad.UsuarioActual;
import com.gestorrq.usuario.Usuario;
import com.gestorrq.usuario.UsuarioRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class PaginaService {

    public record PaginaResumenDto(Long id, String titulo, String icono, Ambito ambito, Long rqId, String rqCodigo,
                                   String extracto, String autor, Long autorId, Instant actualizadoEn) {}

    public record PaginaDetalleDto(PaginaResumenDto pagina, Map<String, Object> contenido, Long version, boolean puedeEditar) {}

    public record CrearPaginaRequest(String titulo, String icono, Ambito ambito, Long rqId, Map<String, Object> contenido) {}

    public record ActualizarPaginaRequest(String titulo, String icono, Map<String, Object> contenido, Long version) {}

    private static final int LARGO_EXTRACTO = 240;

    private final PaginaRepository paginas;
    private final RequerimientoRepository rqs;
    private final UsuarioRepository usuarios;
    private final NotificadorRq notificador;

    public PaginaService(PaginaRepository paginas, RequerimientoRepository rqs, UsuarioRepository usuarios, NotificadorRq notificador) {
        this.paginas = paginas;
        this.rqs = rqs;
        this.usuarios = usuarios;
        this.notificador = notificador;
    }

    // ------------------------------------------------------------------ lectura

    @Transactional(readOnly = true)
    public List<PaginaResumenDto> listar(Ambito ambito, Long rqId, String q, UsuarioActual actor) {
        List<Pagina> lista;
        if (q != null && !q.isBlank()) {
            String like = "%" + q.trim().toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            lista = paginas.buscar(like, actor.id(), PageRequest.of(0, 100));
        } else if (ambito == Ambito.RQ) {
            if (rqId == null) {
                lista = paginas.deRqsActivos(PageRequest.of(0, 100)); // todas las notas de RQs (más recientes)
            } else {
                exigirRq(rqId);
                lista = paginas.findByRqIdAndEliminadoEnIsNullOrderByActualizadoEnDesc(rqId);
            }
        } else if (ambito == Ambito.PRIVADA) {
            lista = paginas.findByAmbitoAndPropietarioIdAndEliminadoEnIsNullOrderByActualizadoEnDesc(Ambito.PRIVADA, actor.id());
        } else if (ambito == Ambito.COMPARTIDA) {
            lista = paginas.findByAmbitoAndEliminadoEnIsNullOrderByActualizadoEnDesc(Ambito.COMPARTIDA);
        } else {
            throw NegocioException.invalido("AMBITO_REQUERIDO", "Indica el ámbito o un texto de búsqueda");
        }
        return resumenes(lista);
    }

    @Transactional(readOnly = true)
    public PaginaDetalleDto detalle(Long id, UsuarioActual actor) {
        Pagina p = visible(id, actor);
        return new PaginaDetalleDto(resumenes(List.of(p)).get(0), p.getContenido(), p.getVersion(), puedeEditar(p, actor));
    }

    // ---------------------------------------------------------------- escritura

    @Transactional
    public PaginaDetalleDto crear(CrearPaginaRequest req, UsuarioActual actor) {
        if (req.ambito() == null) throw NegocioException.invalido("AMBITO_REQUERIDO", "Indica el ámbito de la página");
        Requerimiento rq = null;
        if (req.ambito() == Ambito.RQ) {
            if (req.rqId() == null) throw NegocioException.invalido("RQ_REQUERIDO", "Una nota de RQ necesita el RQ");
            rq = exigirRq(req.rqId());
        } else if (req.rqId() != null) {
            throw NegocioException.invalido("RQ_NO_PERMITIDO", "Solo las páginas de ámbito RQ se vinculan a un requerimiento");
        }
        Pagina p = new Pagina();
        p.setAmbito(req.ambito());
        p.setRqId(req.rqId());
        p.setTitulo(tituloLimpio(req.titulo()));
        p.setIcono(iconoLimpio(req.icono()));
        p.setContenido(req.contenido());
        p.setResumenTexto(TextoPlano.extracto(req.contenido(), LARGO_EXTRACTO));
        p.setPropietarioId(actor.id());
        p.setActualizadoPor(actor.id());
        p = paginas.saveAndFlush(p);
        if (rq != null) {
            notificador.cambio(rq, "NOTA", actor.nombre() + " creó la nota «" + p.getTitulo() + "» en " + rq.getCodigo(), actor, false, List.of());
        }
        return new PaginaDetalleDto(resumenes(List.of(p)).get(0), p.getContenido(), p.getVersion(), true);
    }

    @Transactional
    public PaginaDetalleDto actualizar(Long id, ActualizarPaginaRequest req, UsuarioActual actor) {
        Pagina p = visible(id, actor);
        if (!puedeEditar(p, actor)) throw NegocioException.prohibido("No puedes editar esta página");
        if (req.version() != null && !req.version().equals(p.getVersion())) {
            throw NegocioException.conflicto("CONFLICTO_VERSION", "Alguien más modificó esta página. Recarga e inténtalo de nuevo.");
        }
        if (req.titulo() != null) p.setTitulo(tituloLimpio(req.titulo()));
        p.setIcono(iconoLimpio(req.icono()));
        if (req.contenido() != null) {
            p.setContenido(req.contenido());
            p.setResumenTexto(TextoPlano.extracto(req.contenido(), LARGO_EXTRACTO));
        }
        p.setActualizadoPor(actor.id());
        p = paginas.saveAndFlush(p);
        return new PaginaDetalleDto(resumenes(List.of(p)).get(0), p.getContenido(), p.getVersion(), true);
    }

    /** Borrado lógico. Autor o ADMIN (las privadas, solo su dueño). */
    @Transactional
    public void eliminar(Long id, UsuarioActual actor) {
        Pagina p = visible(id, actor);
        boolean esDueno = p.getPropietarioId().equals(actor.id());
        if (!esDueno && !(actor.esAdmin() && p.getAmbito() != Ambito.PRIVADA)) {
            throw NegocioException.prohibido("Solo el autor o un administrador puede eliminar la página");
        }
        p.setEliminadoEn(Instant.now());
        if (p.getAmbito() == Ambito.RQ) {
            rqs.buscarActivo(p.getRqId()).ifPresent(rq ->
                notificador.cambio(rq, "NOTA", actor.nombre() + " eliminó la nota «" + p.getTitulo() + "» de " + rq.getCodigo(), actor, false, List.of()));
        }
    }

    // ------------------------------------------------------------------ helpers

    /** Carga la página aplicando las reglas de visibilidad; si no la puede ver, responde "no encontrada" (no revela que existe). */
    private Pagina visible(Long id, UsuarioActual actor) {
        Pagina p = paginas.findByIdAndEliminadoEnIsNull(id).orElseThrow(() -> NegocioException.noEncontrado("Página", id));
        boolean ok = switch (p.getAmbito()) {
            case COMPARTIDA -> true;
            case PRIVADA -> p.getPropietarioId().equals(actor.id());
            case RQ -> rqs.buscarActivo(p.getRqId()).isPresent();
        };
        if (!ok) throw NegocioException.noEncontrado("Página", id);
        return p;
    }

    private boolean puedeEditar(Pagina p, UsuarioActual actor) {
        return p.getAmbito() == Ambito.PRIVADA ? p.getPropietarioId().equals(actor.id()) : !actor.roles().isEmpty();
    }

    private Requerimiento exigirRq(Long rqId) {
        return rqs.buscarActivo(rqId).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", rqId));
    }

    private static String tituloLimpio(String t) {
        String limpio = t == null ? "" : t.trim();
        if (limpio.isEmpty()) return "Sin título";
        return limpio.length() > 200 ? limpio.substring(0, 200) : limpio;
    }

    private static final java.util.regex.Pattern ICONO_MATERIAL = java.util.regex.Pattern.compile("^mi:[a-z0-9-]{1,30}(:#[0-9A-Fa-f]{6})?$");

    /** Icono Material ("mi:clave[:#color]") o, por compatibilidad con páginas antiguas, un emoji corto. Otra cosa se descarta. */
    private static String iconoLimpio(String i) {
        if (i == null || i.isBlank()) return null;
        String limpio = i.trim();
        if (ICONO_MATERIAL.matcher(limpio).matches()) return limpio;
        boolean emoji = !limpio.startsWith("mi:") && limpio.codePointCount(0, limpio.length()) <= 4;
        return emoji ? limpio : null;
    }

    private List<PaginaResumenDto> resumenes(List<Pagina> lista) {
        if (lista.isEmpty()) return List.of();
        Map<Long, String> codigos = rqs.findAllById(lista.stream().map(Pagina::getRqId).filter(Objects::nonNull).collect(Collectors.toSet()))
            .stream().collect(Collectors.toMap(Requerimiento::getId, Requerimiento::getCodigo));
        Map<Long, String> autores = usuarios.findByIdIn(lista.stream().map(Pagina::getPropietarioId).collect(Collectors.toSet()))
            .stream().collect(Collectors.toMap(Usuario::getId, Usuario::getNombre));
        return lista.stream().map(p -> new PaginaResumenDto(p.getId(), p.getTitulo(), p.getIcono(), p.getAmbito(), p.getRqId(),
            p.getRqId() == null ? null : codigos.get(p.getRqId()), p.getResumenTexto(),
            autores.getOrDefault(p.getPropietarioId(), "?"), p.getPropietarioId(), p.getActualizadoEn())).toList();
    }
}
