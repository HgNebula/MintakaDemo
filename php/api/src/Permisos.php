<?php

/**
 * Quién puede hacer qué con un RQ. Una sola fuente de verdad (el frontend tiene su espejo en ui/permisos.ts).
 *
 *  - ADMIN / COORDINADOR ("gestores"): ven y atienden todos los RQs; solo ellos asignan responsables y fijan las fechas de inicio y fin.
 *  - ANALISTA y COMERCIAL ("autores"): suben RQs y pueden editar los SUYOS mientras estén en el estado inicial (Pendiente); después, solo ver y comentar.
 *    El comercial es quien manda hacer los RQs: mismos permisos que el analista, no asigna.
 *  - DESARROLLADOR: ve todos los RQs, pero solo "atiende" (estado, checklist) y edita los que tiene asignados.
 *  - Comentar y las notas/documentos están abiertos a todos los roles.
 * Una persona puede tener varios roles: los permisos se suman.
 */
class Permisos
{
    public static function tiene(array $u, array $roles)
    {
        return count(array_intersect($roles, $u['roles'])) > 0;
    }

    /** Analista o comercial: suben RQs y editan los suyos mientras están Pendientes. */
    public static function autor(array $u)
    {
        return self::tiene($u, ['ANALISTA', 'COMERCIAL']);
    }

    /**
     * Adjuntar archivos a un RQ: coordinador, administrador y desarrolladores. Los analistas y el comercial NO: documentan el
     * requerimiento en la propia plataforma (Especificación y Notas del RQ, estilo Notion), sin depender de PDF ni Excel.
     */
    public static function puedeAdjuntar(array $u)
    {
        return self::tiene($u, ['ADMIN', 'COORDINADOR', 'DESARROLLADOR']);
    }

    /** Fijar o cambiar la fecha de inicio y de fin: solo el coordinador (que las acuerda con el desarrollador) y el administrador. */
    public static function puedeFechar(array $u)
    {
        return self::gestor($u);
    }

    /** Administrador o coordinador: gestionan todo. */
    public static function gestor(array $u)
    {
        return self::tiene($u, ['ADMIN', 'COORDINADOR']);
    }

    public static function esResponsable($rqId, array $u)
    {
        return Db::una('SELECT 1 FROM rq_responsables WHERE rq_id = ? AND usuario_id = ? LIMIT 1', [$rqId, $u['id']]) !== null;
    }

    /** Editar los datos del RQ, su especificación, portada, imágenes y adjuntos. $rq = fila de Rqs::SELECT. */
    public static function puedeEditar(array $rq, array $u)
    {
        if (self::gestor($u)) return true;
        if (self::autor($u) && (int) $rq['creado_por'] === (int) $u['id'] && Util::bool($rq['e_es_inicial'])) return true;
        return self::tiene($u, ['DESARROLLADOR']) && self::esResponsable($rq['id'], $u);
    }

    public static function exigirEditar(array $rq, array $u)
    {
        if (self::puedeEditar($rq, $u)) return;
        if (self::autor($u) && (int) $rq['creado_por'] === (int) $u['id']) {
            throw NegocioException::prohibido('Solo puedes editar tus RQs mientras estén en estado ' . self::nombreEstadoInicial() . '. Después, coméntalos.');
        }
        if (self::autor($u)) throw NegocioException::prohibido('Solo puedes editar los RQs que tú subiste');
        if (self::tiene($u, ['DESARROLLADOR'])) throw NegocioException::prohibido('Este RQ no está asignado a ti');
        throw NegocioException::prohibido('No tienes permiso para modificar este RQ');
    }

    /** Atender el RQ: cambiar su estado y llevar su checklist. */
    public static function puedeAtender(array $rq, array $u)
    {
        return self::gestor($u) || (self::tiene($u, ['DESARROLLADOR']) && self::esResponsable($rq['id'], $u));
    }

    public static function exigirAtender(array $rq, array $u)
    {
        if (self::puedeAtender($rq, $u)) return;
        if (self::tiene($u, ['DESARROLLADOR'])) throw NegocioException::prohibido('Este RQ no está asignado a ti: solo el coordinador o los desarrolladores asignados pueden atenderlo');
        throw NegocioException::prohibido('Solo el coordinador y los desarrolladores asignados atienden los RQs');
    }

    private static function nombreEstadoInicial()
    {
        return Flujo::estadoInicial()['nombre'];
    }
}
