<?php

/** Tabla de rutas de la API (equivale a los @RestController del backend Java). */

$ADMIN = ['ADMIN'];
$CREA = ['ADMIN', 'ANALISTA', 'COMERCIAL']; // sube RQs y da de alta clientes/herramientas
$GESTION = ['ADMIN', 'COORDINADOR'];      // asigna responsables y gestiona usuarios
$SOPORTE = ['ADMIN', 'COORDINADOR', 'DESARROLLADOR']; // registran soportes (los suyos)
$TODOS = ['ADMIN', 'ANALISTA', 'COMERCIAL', 'COORDINADOR', 'DESARROLLADOR']; // los demás permisos se comprueban por RQ (Permisos)

$r = new Router();

// ---- Diagnóstico del servidor (público, sin secretos)
$r->get('/api/salud', ['Salud', 'diagnostico'], true);

// ---- Autenticación
$r->get('/api/auth/config', ['AuthApi', 'config'], true);
$r->post('/api/auth/dev-login', ['AuthApi', 'devLogin'], true);
$r->post('/api/auth/piloto', ['AuthApi', 'piloto'], true);
$r->post('/api/auth/microsoft', ['AuthApi', 'microsoft'], true);
$r->get('/api/auth/me', ['AuthApi', 'yo']);
$r->put('/api/auth/mi-clave', ['AuthApi', 'miClave']);

// ---- Catálogos, usuarios y preferencias
$r->get('/api/clientes', ['Catalogos', 'clientes']);
$r->post('/api/clientes', ['Catalogos', 'crearCliente'], false, $CREA);
$r->put('/api/clientes/{id}', ['Catalogos', 'editarCliente'], false, $CREA);
$r->get('/api/herramientas', ['Catalogos', 'herramientas']);
$r->post('/api/herramientas', ['Catalogos', 'crearHerramienta'], false, $CREA);
$r->put('/api/herramientas/{id}', ['Catalogos', 'editarHerramienta'], false, $CREA);

$r->get('/api/usuarios', ['Usuarios', 'listar']);
$r->get('/api/usuarios/fotos', ['Fotos', 'mapa']);
$r->post('/api/usuarios/yo/foto', ['Fotos', 'cambiar']);
$r->delete('/api/usuarios/yo/foto', ['Fotos', 'quitar']);
$r->get('/api/usuarios/roles', ['Usuarios', 'codigosRol']);
$r->post('/api/usuarios', ['Usuarios', 'crear'], false, $GESTION);
$r->put('/api/usuarios/{id}', ['Usuarios', 'actualizar'], false, $GESTION);
$r->delete('/api/usuarios/{id}', ['Usuarios', 'eliminar'], false, $GESTION);
$r->put('/api/usuarios/{id}/clave', ['Usuarios', 'establecerClave'], false, $GESTION);
$r->delete('/api/usuarios/{id}/clave', ['Usuarios', 'quitarClave'], false, $GESTION);
$r->get('/api/preferencias/fondo', ['Usuarios', 'fondo']);
$r->put('/api/preferencias/fondo', ['Usuarios', 'cambiarFondo']);

// ---- Flujo de estados
$r->get('/api/flujo', ['Flujo', 'endpoint']);

// ---- Requerimientos
$r->get('/api/rqs', ['Rqs', 'listar']);
$r->get('/api/rqs/tablero', ['Rqs', 'tablero']);
$r->get('/api/rqs/calendario', ['Rqs', 'calendario']);
$r->get('/api/rqs/{id}', ['Rqs', 'detalle']);
$r->get('/api/rqs/{id}/historial', ['Rqs', 'historial']);
$r->post('/api/rqs', ['Rqs', 'crear'], false, $CREA);
$r->put('/api/rqs/{id}', ['Rqs', 'actualizar'], false, $TODOS);
$r->put('/api/rqs/{id}/contenido', ['Rqs', 'guardarContenido'], false, $TODOS);
$r->put('/api/rqs/{id}/portada', ['Rqs', 'portada'], false, $TODOS);
$r->put('/api/rqs/{id}/responsables', ['Rqs', 'responsables'], false, $GESTION); // solo el coordinador (o admin) asigna
$r->post('/api/rqs/{id}/transicion', ['Rqs', 'transicion']);
$r->delete('/api/rqs/{id}', ['Rqs', 'eliminar'], false, $GESTION); // administrador y coordinador eliminan sin pedir permiso

// ---- Comentarios y checklist
$r->get('/api/rqs/{rqId}/comentarios', ['RqExtras', 'comentarios']);
$r->post('/api/rqs/{rqId}/comentarios', ['RqExtras', 'comentar']);
$r->delete('/api/comentarios/{id}', ['RqExtras', 'borrarComentario']);
$r->get('/api/rqs/{rqId}/checklist', ['RqExtras', 'checklist']);
$r->post('/api/rqs/{rqId}/checklist', ['RqExtras', 'agregarItem']);
$r->put('/api/checklist/{id}', ['RqExtras', 'actualizarItem']);
$r->delete('/api/checklist/{id}', ['RqExtras', 'borrarItem']);

// ---- Adjuntos e imágenes
$r->get('/api/rqs/{rqId}/adjuntos', ['Adjuntos', 'listar']);
$r->post('/api/rqs/{rqId}/adjuntos', ['Adjuntos', 'subir']);
$r->post('/api/rqs/{rqId}/imagenes', ['Adjuntos', 'subirImagen'], false, $TODOS);
$r->post('/api/imagenes', ['Adjuntos', 'subirImagenSuelta']);
$r->get('/api/adjuntos/{id}/descargar', ['Adjuntos', 'descargar']);
$r->get('/api/imagenes/{clave}', ['Adjuntos', 'imagen'], true); // público: <img> no envía Bearer; la clave es un UUID
$r->delete('/api/adjuntos/{id}', ['Adjuntos', 'eliminar']);

// ---- Presencia (quién está y dónde; ruta ligera: no toca la base)
$r->post('/api/presencia', ['Presencia', 'actualizar'], true);

// ---- Notificaciones, actividad y tiempo real (consulta periódica)
$r->get('/api/actividad', ['Notificaciones', 'actividad']);
$r->get('/api/notificaciones', ['Notificaciones', 'listar']);
$r->get('/api/notificaciones/no-leidas', ['Notificaciones', 'noLeidas']);
$r->post('/api/notificaciones/leer-todas', ['Notificaciones', 'leerTodas']);
$r->post('/api/notificaciones/{id}/leida', ['Notificaciones', 'leida']);
$r->get('/api/eventos/desde', ['Notificaciones', 'eventosDesde']);

// ---- Indicadores y bandeja «Por atender» (solo coordinador y administrador)
$r->get('/api/kpis', ['Kpis', 'resumen'], false, $GESTION);
$r->get('/api/atencion', ['Atencion', 'resumen'], false, $GESTION);

// ---- Fases de un RQ (ver: todos; proponer: quien atiende el RQ; asignar: coordinador/administrador)
$r->get('/api/rqs/{rqId}/fases', ['Fases', 'listar']);
$r->post('/api/rqs/{rqId}/fases', ['Fases', 'crear']);
$r->put('/api/rqs/{rqId}/fases/{faseId}', ['Fases', 'actualizar']);
$r->put('/api/rqs/{rqId}/fases/{faseId}/asignacion', ['Fases', 'asignar'], false, $GESTION);
$r->post('/api/rqs/{rqId}/fases/{faseId}/estado', ['Fases', 'estado']);
$r->delete('/api/rqs/{rqId}/fases/{faseId}', ['Fases', 'eliminar']);
$r->get('/api/fases', ['Fases', 'deUsuario']);

// ---- Soportes (los registra quien los atiende)
$r->get('/api/soportes', ['Soportes', 'listar'], false, $SOPORTE);
$r->post('/api/soportes', ['Soportes', 'crear'], false, $SOPORTE);
$r->put('/api/soportes/{id}', ['Soportes', 'actualizar'], false, $SOPORTE);
$r->post('/api/soportes/{id}/cerrar', ['Soportes', 'cerrar'], false, $SOPORTE);
$r->post('/api/soportes/{id}/evidencia', ['Soportes', 'subirEvidencia'], false, $SOPORTE);
$r->post('/api/soportes/{id}/ayuda', ['Soportes', 'pedirAyuda'], false, $SOPORTE);
$r->delete('/api/soportes/{id}', ['Soportes', 'eliminar'], false, $SOPORTE);

// ---- Documentos (páginas estilo Notion)
$r->get('/api/paginas', ['Paginas', 'listar']);
$r->get('/api/paginas/{id}', ['Paginas', 'detalle']);
$r->post('/api/paginas', ['Paginas', 'crear']);
$r->put('/api/paginas/{id}', ['Paginas', 'actualizar']);
$r->delete('/api/paginas/{id}', ['Paginas', 'eliminar']);

// ---- Eliminación con aprobación y papelera
$r->get('/api/rqs/{id}/impacto-eliminacion', ['Eliminacion', 'impacto']);
$r->post('/api/rqs/{id}/solicitud-eliminacion', ['Eliminacion', 'solicitar']);
$r->get('/api/solicitudes-eliminacion', ['Eliminacion', 'listar'], false, $GESTION);
$r->post('/api/solicitudes-eliminacion/{id}/aprobar', ['Eliminacion', 'aprobar'], false, $GESTION);
$r->post('/api/solicitudes-eliminacion/{id}/rechazar', ['Eliminacion', 'rechazar'], false, $GESTION);
// ---- Sincronizar con Smartsheet (CSV exportado; solo administrador)
$r->post('/api/importaciones/smartsheet', ['ImportacionApi', 'smartsheet'], false, $ADMIN);
$r->get('/api/papelera', ['Eliminacion', 'papelera'], false, $GESTION);
$r->post('/api/papelera/{id}/restaurar', ['Eliminacion', 'restaurar'], false, $GESTION);

return $r;
