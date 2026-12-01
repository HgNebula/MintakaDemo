<?php

/**
 * Bandeja «Por atender» del coordinador y el administrador: lo que ESPERA una acción suya. A diferencia de una notificación (que se lee y
 * se va), un pendiente de esta bandeja no desaparece hasta que se resuelve: no se puede pasar por alto. La interfaz lo muestra como una
 * cuenta roja en el menú y un aviso en las pantallas principales.
 *   · Fases propuestas sin responsable (alguien dividió un RQ y falta asignar la parte).
 *   · RQs entregados a Calidad que falta confirmar como Terminados.
 *   · RQs pendientes sin asignar.
 *   · RQs con todas las fases finalizadas que aún no se entregaron a Calidad.
 */
class Atencion
{
    const LIMITE = 30;

    public static function resumen($p, $u)
    {
        $l = self::LIMITE;
        $fases = Db::todas(
            "SELECT f.id, f.rq_id, f.numero, f.titulo, f.creado_en, r.codigo, r.titulo AS rq_titulo, u.nombre AS creador
             FROM rq_fases f JOIN requerimientos r ON r.id = f.rq_id AND r.eliminado_en IS NULL JOIN estados e ON e.id = r.estado_actual_id AND e.es_final = 0
             JOIN usuarios u ON u.id = f.creado_por WHERE f.estado = 'PENDIENTE' ORDER BY f.creado_en LIMIT $l"
        );
        $porConfirmar = Db::todas(
            "SELECT r.id, r.codigo, r.titulo, r.actualizado_en FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.codigo = 'CALIDAD' ORDER BY r.actualizado_en LIMIT $l"
        );
        $sinAsignar = Db::todas(
            "SELECT r.id, r.codigo, r.titulo, r.creado_en FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.es_inicial = 1 ORDER BY r.creado_en LIMIT $l"
        );
        $completas = Db::todas(
            "SELECT r.id, r.codigo, r.titulo, r.actualizado_en FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.es_final = 0 AND e.codigo <> 'CALIDAD'
               AND EXISTS (SELECT 1 FROM rq_fases f WHERE f.rq_id = r.id)
               AND NOT EXISTS (SELECT 1 FROM rq_fases f WHERE f.rq_id = r.id AND f.estado <> 'FINALIZADO')
             ORDER BY r.actualizado_en LIMIT $l"
        );
        $rq = function ($f, $fechaCampo) {
            return ['id' => (int) $f['id'], 'codigo' => $f['codigo'], 'titulo' => $f['titulo'], 'desde' => Util::iso($f[$fechaCampo])];
        };
        $lista = [
            'fasesSinAsignar' => array_map(function ($f) {
                return ['faseId' => (int) $f['id'], 'rqId' => (int) $f['rq_id'], 'codigo' => $f['codigo'] . '-F' . (int) $f['numero'], 'titulo' => $f['titulo'],
                    'rqCodigo' => $f['codigo'], 'rqTitulo' => $f['rq_titulo'], 'propuestaPor' => $f['creador'], 'desde' => Util::iso($f['creado_en'])];
            }, $fases),
            'porConfirmar' => array_map(function ($f) use ($rq) { return $rq($f, 'actualizado_en'); }, $porConfirmar),
            'sinAsignar' => array_map(function ($f) use ($rq) { return $rq($f, 'creado_en'); }, $sinAsignar),
            'fasesCompletas' => array_map(function ($f) use ($rq) { return $rq($f, 'actualizado_en'); }, $completas),
        ];
        $total = 0;
        foreach ($lista as $l2) $total += count($l2);
        Http::json(array_merge(['total' => $total], $lista));
    }
}
