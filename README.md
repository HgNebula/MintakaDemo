# MintakaRQ

Plataforma web para gestionar **requerimientos (RQs)** de un equipo de desarrollo: grilla estilo Smartsheet, flujo de estados estricto estilo ClickUp, editor de documentos estilo Notion y tablero Kanban estilo Trello. Hecha con **React + TypeScript** en el frontend y dos implementaciones equivalentes de la API: **Spring Boot (Java 17)** y **PHP 7.4+**.

> Versión de demostración: los datos, correos y usuarios de los ejemplos son inventados.

![Tabla de requerimientos](docs/img/tabla.png)

## Capturas

<table>
  <tr>
    <td width="50%"><b>Kanban</b> con arrastrar y soltar<br><img src="docs/img/kanban.png" alt="Tablero Kanban" /></td>
    <td width="50%"><b>Cronograma</b> por responsable<br><img src="docs/img/cronograma.png" alt="Cronograma por responsable" /></td>
  </tr>
  <tr>
    <td><b>Detalle de un RQ</b>: checklist, comentarios, adjuntos y especificación<br><img src="docs/img/detalle.png" alt="Detalle de un requerimiento" /></td>
    <td><b>Indicadores</b>: estado del área y carga por persona<br><img src="docs/img/indicadores.png" alt="Indicadores" /></td>
  </tr>
  <tr>
    <td colspan="2"><b>Modo oscuro</b><br><img src="docs/img/modo-oscuro.png" alt="Modo oscuro" /></td>
  </tr>
</table>

## Qué hace

- **Requerimientos con flujo de estados** controlado por rol (administrador, coordinador, analista, desarrollador, QA y comercial): cada rol solo puede hacer las transiciones que le corresponden (Pendiente → Asignado → En desarrollo → En Calidad → Terminado).
- **Cuatro vistas** de los mismos datos: tabla, Kanban, calendario y cronograma (se mueven las barras para cambiar fechas).
- **Fases por RQ**: un requerimiento se divide en partes con responsable, fechas y estado propios (código `RQEC0000123-F1`).
- **Presencia en vivo**: quién está conectado y dónde tiene el cursor en el Kanban.
- **Editor de documentos** por RQ (especificación y notas), checklist con responsables, comentarios y adjuntos.
- **Indicadores (KPIs)**: RQs por estado, vencidos, carga por persona y alertas de atención.
- **Notificaciones** y actividad.
- **Importación** de una hoja exportada de Smartsheet (Excel o CSV) conservando código, estado, fechas y responsables.
- **Inicio de sesión** con Microsoft 365 (Entra ID, validando el `id_token` por JWKS) o con usuario y contraseña propia.
- **Adjuntos** en disco local o en **Azure Blob Storage** (máx. 8 MB por archivo).

## Dos backends, un mismo frontend

- **`backend/`**: Spring Boot (Java 17), JPA y migraciones Flyway.
- **`php/`**: la misma API en PHP 7.4+, pensada para alojamientos compartidos donde no se puede ejecutar Java. Comparten base de datos y adjuntos.
- **`frontend/`**: React + Vite + TypeScript, sirve para cualquiera de los dos.

## Demo en vivo (la API PHP corriendo en tu navegador)

**https://hgnebula.github.io/demos/mintakarq/index.html**

- No hay servidor: la API de `php/` corre **sin cambios** dentro del navegador, con PHP 8.3 compilado a WebAssembly ([php-wasm](https://github.com/WordPress/wordpress-playground), el motor de WordPress Playground).
- La base es **SQLite** en lugar de MySQL (`DB_DRIVER=sqlite`):
  - [`php/api/src/DialectoSqlite.php`](php/api/src/DialectoSqlite.php) traduce al vuelo lo propio de MySQL.
  - [`php/demo/esquema-sqlite.sql`](php/demo/esquema-sqlite.sql) es el esquema.
  - Con esta combinación, `escenario.php` pasa sus 529 comprobaciones.
- El frontend usa un service worker que entrega las llamadas a `/api` a un Web Worker con PHP. Los datos se guardan en IndexedDB y nunca salen del navegador. Código en [`frontend/src/demo/`](frontend/src/demo/).
- Al entrar, **ORI** (una mascota guía) ofrece un tutorial paso a paso y luego responde preguntas frecuentes. El guion está en [`frontend/src/demo/ori-mintaka.ts`](frontend/src/demo/ori-mintaka.ts); la mascota viene del proyecto ori-guia, copiada en `frontend/src/demo/ori/`.
- Compilar: `cd frontend && npm run build:demo` (sale en `dist-demo/`; el build normal no incluye nada de esto).

## Requisitos

- Java 17 y Maven 3.9+ (backend Java), o PHP 7.4+ con `pdo_mysql` (backend PHP)
- Node 20+ y npm
- MySQL 8 o MariaDB 10.4+

## Arrancar en local

### Opción A: backend Java (puerto 8080)

```bash
cd backend
# PowerShell:  $env:DB_PASSWORD = "tu_clave"      Bash:  export DB_PASSWORD=tu_clave
mvn spring-boot:run
```
La base `gestor_rq` se crea sola y el perfil `dev` (por defecto) crea usuarios de prueba y habilita el login sin Microsoft.

| Variable | Por defecto | Para qué |
|---|---|---|
| `DB_URL` | `jdbc:mysql://localhost:3306/gestor_rq?...` | Conexión MySQL |
| `DB_USER` / `DB_PASSWORD` | `root` / vacío | Credenciales |
| `JWT_SECRET` | aleatorio al arrancar | Firma de sesiones (≥ 32 caracteres; obligatorio en producción) |
| `AZURE_TENANT_ID` / `AZURE_CLIENT_ID` | vacío | Activa el login con Microsoft 365 |
| `ADMIN_EMAILS` | vacío | Correos (coma) que serán ADMIN al entrar por Microsoft la primera vez |
| `STORAGE_TIPO` / `STORAGE_ROOT` | `local` / `./storage` | Dónde se guardan los adjuntos |
| `AZURE_STORAGE_CONNECTION_STRING` / `AZURE_STORAGE_CONTAINER` | vacío / `gestion-rq` | Adjuntos en Azure Blob (`STORAGE_TIPO=azure-blob`) |
| `CORS_ORIGINS` | `http://localhost:5173` | Orígenes permitidos |

### Opción B: backend PHP (puerto 8080)

La API PHP **no crea el esquema**: aplica las migraciones de `backend/src/main/resources/db/migration` (V1 a V13, en orden) a una base vacía, crea los usuarios que vayas a usar (tablas `usuarios` y `usuario_roles`) y arranca el servidor integrado:

```bash
cd php
export DB_HOST=127.0.0.1 DB_NAME=gestor_rq DB_USER=root DB_PASSWORD=
export JWT_SECRET=un-texto-largo-de-mas-de-32-caracteres
export DEV_LOGIN=true            # SOLO en desarrollo: permite entrar con los usuarios de prueba
php -S localhost:8080 dev-router.php
```
También se puede copiar `php/api/config.local.php.ejemplo` como `php/api/config.local.php` en lugar de usar variables de entorno.

### Frontend (puerto 5173, reenvía `/api` al backend)

```bash
cd frontend
npm install        # usa legacy-peer-deps (ver .npmrc)
npm run dev        # con la API PHP u otro puerto: VITE_BACKEND_URL=http://localhost:8081 npm run dev
```
Abre http://localhost:5173 y entra con un usuario de desarrollo (`admin@dev.local`, `analista@dev.local`, `dev@dev.local` o `qa@dev.local`).

## Pruebas

```bash
cd backend && mvn test                         # pruebas del backend Java
cd frontend && npx tsc -b && npx vite build    # tipos y compilación del frontend
php php/tests/microsoft.php                    # validación del token de Microsoft (23 comprobaciones)
php php/tests/escenario.php                    # recorrido completo de la API PHP: 529 comprobaciones
```
`escenario.php` **escribe datos**: úsalo solo contra una base de pruebas vacía (por defecto `gestor_rq_test` en `127.0.0.1:3399`, ajustable con `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD`) y contra una API arrancada con `DEV_LOGIN=true`, `ACCESO_PILOTO_CLAVE=codigo-de-prueba-123` y `ADMIN_EMAILS=jefe@empresa.com` en `http://127.0.0.1:8082`. Los usuarios `admin@dev.local` (Admin Dev), `analista@dev.local`, `dev@dev.local` y `qa@dev.local` (Quino QA) deben existir antes con sus roles.

## Estructura

```
backend/    API Spring Boot (controladores, servicios, JPA, migraciones Flyway)
php/api/    API en PHP (router, servicios, validación del token de Microsoft)
php/tests/  pruebas de la API PHP y recorrido de navegador
php/demo/   esquema SQLite para la demo en vivo (PHP en WebAssembly)
frontend/   React + Vite + TypeScript (src/demo/: demo en vivo con php-wasm)
docs/img/   capturas del README
```
