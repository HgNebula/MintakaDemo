<?php

/** Validación de cuerpos JSON (equivale a las anotaciones @NotBlank/@Size del backend Java). */
class Validar
{
    private $errores = [];
    private $cuerpo;

    public function __construct($cuerpo)
    {
        $this->cuerpo = $cuerpo;
    }

    public function texto($campo, $obligatorio, $max = null)
    {
        $v = $this->cuerpo->$campo ?? null;
        if ($v !== null && !is_string($v)) {
            $this->errores[$campo] = 'debe ser texto';
        } elseif ($obligatorio && ($v === null || trim($v) === '')) {
            $this->errores[$campo] = 'no debe estar vacío';
        } elseif ($max !== null && $v !== null && mb_strlen($v) > $max) {
            $this->errores[$campo] = "el tamaño debe estar entre 0 y $max";
        }
        return $this;
    }

    public function patron($campo, $regex, $mensaje)
    {
        $v = $this->cuerpo->$campo ?? null;
        if ($v !== null && !preg_match($regex, (string) $v)) $this->errores[$campo] = $mensaje;
        return $this;
    }

    public function requerido($campo)
    {
        if (!isset($this->cuerpo->$campo)) $this->errores[$campo] = 'no debe ser nulo';
        return $this;
    }

    public function lista($campo, $obligatoria = false, $noVacia = false)
    {
        $v = $this->cuerpo->$campo ?? null;
        if ($v !== null && !is_array($v)) $this->errores[$campo] = 'debe ser una lista';
        elseif ($obligatoria && $v === null) $this->errores[$campo] = 'no debe ser nulo';
        elseif ($noVacia && (!is_array($v) || count($v) === 0)) $this->errores[$campo] = 'no debe estar vacío';
        return $this;
    }

    public function correo($campo)
    {
        $v = $this->cuerpo->$campo ?? null;
        if ($v !== null && !filter_var($v, FILTER_VALIDATE_EMAIL)) $this->errores[$campo] = 'debe ser una dirección de correo electrónico con formato correcto';
        return $this;
    }

    /** Nombre de usuario para entrar: 3 a 100 caracteres (cualquier letra, número, espacio o signo). Puede ser un correo, un nombre con espacios o cualquier otro. */
    public function usuario($campo)
    {
        $v = $this->cuerpo->$campo ?? null;
        if ($v !== null && !preg_match('/^[\p{L}\p{N}][^\p{C}]{2,99}$/u', Util::usuario($v))) {
            $this->errores[$campo] = 'debe tener de 3 a 100 caracteres y empezar con una letra o un número';
        }
        return $this;
    }

    /** Lanza el error 400 si algún campo falló. */
    public function ok()
    {
        if ($this->errores) throw NegocioException::validacion($this->errores);
    }
}
