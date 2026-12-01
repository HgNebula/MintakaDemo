<?php

/** Máquina de estados leída de las tablas estados y transiciones_permitidas. */
class Flujo
{
    public static function dtoEstado(array $e, $prefijo = '')
    {
        return [
            'id' => (int) $e[$prefijo . 'id'],
            'codigo' => $e[$prefijo . 'codigo'],
            'nombre' => $e[$prefijo . 'nombre'],
            'orden' => (int) $e[$prefijo . 'orden'],
            'color' => $e[$prefijo . 'color'],
            'esInicial' => Util::bool($e[$prefijo . 'es_inicial']),
            'esFinal' => Util::bool($e[$prefijo . 'es_final']),
        ];
    }

    public static function estados()
    {
        return array_map([self::class, 'dtoEstado'], Db::todas('SELECT * FROM estados ORDER BY orden ASC'));
    }

    public static function flujo()
    {
        $roles = [];
        $pares = [];
        foreach (Db::todas(
            'SELECT t.estado_origen_id AS o, t.estado_destino_id AS d, r.codigo FROM transiciones_permitidas t JOIN roles r ON r.id = t.rol_id ORDER BY t.id'
        ) as $t) {
            $k = $t['o'] . '>' . $t['d'];
            $roles[$k][] = $t['codigo'];
            $pares[$k] = [(int) $t['o'], (int) $t['d']];
        }
        $transiciones = [];
        foreach ($pares as $k => $par) {
            $r = array_values(array_unique($roles[$k]));
            sort($r);
            $transiciones[] = ['origenId' => $par[0], 'destinoId' => $par[1], 'roles' => $r];
        }
        return ['estados' => self::estados(), 'transiciones' => $transiciones];
    }

    public static function endpoint($p, $u)
    {
        Http::json(self::flujo());
    }

    public static function estadoInicial()
    {
        $e = Db::una('SELECT * FROM estados WHERE es_inicial = 1 ORDER BY id LIMIT 1');
        if (!$e) throw new RuntimeException('No hay un estado marcado como inicial');
        return $e;
    }

    /** Estado por su código (PENDIENTE, ASIGNADO, EN_DESARROLLO, CALIDAD, TERMINADO) o null si no existe (p. ej. falta la migración V10). */
    public static function porCodigo($codigo)
    {
        return Db::una('SELECT * FROM estados WHERE codigo = ?', [$codigo]);
    }

    public static function estado($id)
    {
        $e = Db::una('SELECT * FROM estados WHERE id = ?', [$id]);
        if (!$e) throw NegocioException::noEncontrado('Estado', $id);
        return $e;
    }

    /** Lanza el error de negocio si el cambio origen→destino no existe o ningún rol del usuario puede ejecutarlo. */
    public static function validarTransicion(array $origen, array $destino, array $rolesUsuario)
    {
        if ((int) $origen['id'] === (int) $destino['id']) {
            throw NegocioException::invalido('MISMO_ESTADO', 'El requerimiento ya está en el estado ' . $origen['nombre']);
        }
        $permitido = false;
        if ($rolesUsuario) {
            $permitido = Db::una(
                'SELECT 1 FROM transiciones_permitidas t JOIN roles r ON r.id = t.rol_id WHERE t.estado_origen_id = ? AND t.estado_destino_id = ? AND r.codigo IN (' . Db::marcas($rolesUsuario) . ') LIMIT 1',
                array_merge([$origen['id'], $destino['id']], array_values($rolesUsuario))
            ) !== null;
        }
        if (!$permitido) {
            throw NegocioException::invalido('TRANSICION_NO_PERMITIDA',
                'No se puede pasar de ' . $origen['nombre'] . ' a ' . $destino['nombre'] . ' con tu rol');
        }
    }
}
