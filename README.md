# MintakaRQ

Plataforma web para gestionar **requerimientos (RQs)** de un equipo de desarrollo: grilla estilo Smartsheet, flujo de estados estricto estilo ClickUp, editor de documentos estilo Notion y tablero Kanban estilo Trello. Hecha con **React + TypeScript** en el frontend y dos implementaciones equivalentes de la API: **Spring Boot (Java 17)** y **PHP 7.4+**.

> Proyecto personal de práctica. Los datos, correos y usuarios de los ejemplos son inventados.

## Qué hace

- **Requerimientos con flujo de estados** controlado por rol (administrador, coordinador, analista, desarrollador y comercial): cada rol solo puede hacer las transiciones que le corresponden.
- **Fases por RQ**: un requerimiento se divide en partes con responsable, fechas y estado propios (código `RQEC0000123-F1`).
- **Kanban** con arrastrar y soltar, **presencia en vivo** (quién está conectado y dónde tiene el cursor).
- **Editor de documentos** por RQ (especificación y notas), checklist, comentarios y adjuntos.
- **Indicadores (KPIs)** y alertas de atención.
- **Notificaciones** y actividad.
- **Importación** de una hoja exportada de Smartsheet (Excel o CSV) conservando código, estado, fechas y responsables.
- **Inicio de sesión** con Microsoft 365 (Entra ID, validando el `id_token` por JWKS) o con usuario y contraseña propia.
- **Adjuntos** en disco local o en **Azure Blob Storage** (máx. 8 MB por archivo).

## Dos backends, un mismo frontend

- **`backend/`**: Spring Boot (Java 17), JPA y migraciones Flyway.
- **`php/`**: la misma API en PHP 7.4+, pensada para alojamientos compartidos donde no se puede ejecutar Java. Comparten base de datos y adjuntos.
- **`frontend/`**: React + Vite + TypeScript, sirve para cualquiera de los dos.

## Requisitos

- Java 17 y Maven 3.9+ (backend Java), o PHP 7.4+ con `pdo_mysql` (backend PHP)
- Node 20+ y npm
- MySQL 8 (la base `gestor_rq` se crea sola)

## Arrancar en local

**1. Backend Java** (puerto 8080)
```bash
cd backend
# PowerShell:  $env:DB_PASSWORD = "tu_clave"      Bash:  export DB_PASSWORD=tu_clave
mvn spring-boot:run
```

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

El perfil `dev` (por defecto) crea usuarios de prueba y habilita el login sin Microsoft.

**Backend PHP** (alternativa al Java): copia `php/api/config.local.php.ejemplo` como `php/api/config.local.php`, ajusta la conexión y arranca `cd php && php -S localhost:8080 dev-router.php`.

**2. Frontend** (puerto 5173, reenvía `/api` al backend)
```bash
cd frontend
npm install        # usa legacy-peer-deps (ver .npmrc)
npm run dev
```
Abre http://localhost:5173 y entra con un usuario de desarrollo: `admin@dev.local`, `analista@dev.local`, `dev@dev.local` o `qa@dev.local`.

## Pruebas

```bash
cd backend && mvn test                         # pruebas del backend Java
cd frontend && npx tsc -b && npx vite build    # tipos y compilación del frontend
php php/tests/microsoft.php                    # validación del token de Microsoft (23 comprobaciones)
php php/tests/escenario.php                    # recorrido completo de la API PHP (necesita MySQL)
```

## Estructura

```
backend/    API Spring Boot (controladores, servicios, JPA, migraciones Flyway)
php/api/    API en PHP (router, servicios, validación del token de Microsoft)
php/tests/  pruebas de la API PHP y recorrido de navegador
frontend/   React + Vite + TypeScript
```
