<?php

/** Enrutador mínimo: patrón + método → manejador. */
class Router
{
    private $rutas = [];

    /**
     * @param string        $patron   p. ej. /api/rqs/{id} ({id} y {rqId} son numéricos; {clave} acepta cualquier texto sin "/")
     * @param callable      $manejador function(array $parametros, ?array $usuario)
     * @param bool          $publico  true = no exige sesión
     * @param string[]|null $roles    roles permitidos (cualquiera de ellos); null = cualquier usuario autenticado
     */
    public function agregar($metodo, $patron, $manejador, $publico = false, $roles = null)
    {
        $regex = preg_replace_callback('/\{(\w+)\}/', function ($m) {
            $esId = $m[1] === 'id' || substr($m[1], -2) === 'Id';
            return '(?P<' . $m[1] . '>' . ($esId ? '\d+' : '[^/]+') . ')';
        }, $patron);
        $this->rutas[] = ['metodo' => $metodo, 'regex' => '#^' . $regex . '$#', 'manejador' => $manejador, 'publico' => $publico, 'roles' => $roles];
    }

    public function get($patron, $m, $publico = false, $roles = null) { $this->agregar('GET', $patron, $m, $publico, $roles); }
    public function post($patron, $m, $publico = false, $roles = null) { $this->agregar('POST', $patron, $m, $publico, $roles); }
    public function put($patron, $m, $publico = false, $roles = null) { $this->agregar('PUT', $patron, $m, $publico, $roles); }
    public function delete($patron, $m, $publico = false, $roles = null) { $this->agregar('DELETE', $patron, $m, $publico, $roles); }

    public function despachar($metodo, $ruta)
    {
        $existeRuta = false;
        foreach ($this->rutas as $r) {
            if (!preg_match($r['regex'], $ruta, $m)) continue;
            $existeRuta = true;
            if ($r['metodo'] !== $metodo) continue;
            $params = [];
            foreach ($m as $k => $v) if (!is_int($k)) $params[$k] = $v;
            $usuario = null;
            if (!$r['publico']) $usuario = $r['roles'] ? Auth::exigirRol($r['roles']) : Auth::requerir();
            else $usuario = null; // las rutas públicas no consultan la base para identificar (la presencia usa Auth::ligera)
            call_user_func($r['manejador'], $params, $usuario);
            return;
        }
        if ($existeRuta) throw new NegocioException(405, 'METODO_NO_PERMITIDO', 'Método no permitido');
        throw new NegocioException(404, 'NO_ENCONTRADO', 'Ruta no encontrada');
    }
}
