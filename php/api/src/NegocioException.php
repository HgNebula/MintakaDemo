<?php

/** Error de regla de negocio con código estable para que el frontend pueda reaccionar. */
class NegocioException extends Exception
{
    public $status;
    public $codigo;
    public $campos;

    public function __construct($status, $codigo, $mensaje, $campos = null)
    {
        parent::__construct($mensaje);
        $this->status = $status;
        $this->codigo = $codigo;
        $this->campos = $campos;
    }

    public static function noEncontrado($que, $id)
    {
        return new self(404, 'NO_ENCONTRADO', $que . ' no encontrado: ' . $id);
    }

    public static function invalido($codigo, $mensaje)
    {
        return new self(422, $codigo, $mensaje);
    }

    public static function conflicto($codigo, $mensaje)
    {
        return new self(409, $codigo, $mensaje);
    }

    public static function prohibido($mensaje)
    {
        return new self(403, 'PROHIBIDO', $mensaje);
    }

    /** Errores de validación de campos del cuerpo (equivale a @Valid en el backend Java). */
    public static function validacion(array $campos)
    {
        return new self(400, 'VALIDACION', 'Datos inválidos', $campos);
    }
}
