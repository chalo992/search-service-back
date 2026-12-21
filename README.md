# Search Service – backend

Crawler + búsqueda de sitios con microservicios (NestJS + MongoDB + Auth0).

## Arquitectura (microservicios)

```mermaid
flowchart LR
  B[Navegador / front Next.js] --> G[gateway<br/>Nginx :80]
  X[Sitios externos] -->|GET /search + API Key| G
  G -->|/search| S1[search-api x2]
  G -->|resto| A1[sites-api x2]
  A1 --> M[(MongoDB)]
  S1 --> M
  W[crawler-worker] --> M
  M -. Change Streams .-> W
  M -. Change Streams .-> A1
  W -->|HTTP + cheerio| WEB[Sitios a crawlear]
  A1 -->|valida JWT| AUTH[Auth0 / Google]
```

| Microservicio | Punto de entrada | Responsabilidad |
|---|---|---|
| **gateway** (Nginx) | `nginx/nginx.conf` | Único punto de entrada. `/search` → search-api, `/chat/stream` (SSE) y el resto → sites-api. Balancea entre réplicas |
| **sites-api** | `src/apps/sites-api/main.ts` | Login SSO (Auth0), cuentas y API Keys, sitios, snapshots, documentos, administración y chat. No crawlea |
| **search-api** | `src/apps/search-api/main.ts` | Solo `GET /search` con API Key (lo integran otros sitios). Se escala aparte |
| **crawler-worker** | `src/apps/crawler-worker/main.ts` | Job de crawling de cada sitio según su frecuencia |

Los servicios no se llaman entre sí: se coordinan a través de MongoDB. Cuando sites-api da de alta o
modifica un sitio, el crawler-worker se entera al instante por un **Change Stream** y reprograma el job;
el chat usa el mismo mecanismo para llegar en vivo a usuarios conectados a réplicas distintas.
Cada respuesta trae el header `X-Served-By` con el servicio y el contenedor que la atendió.

## Puesta en marcha

### Desde cero con Docker (recomendado)

Requisitos: **Git** y **Docker Desktop** (o Docker Engine con Compose v2.24+). No hace falta Node,
ni una base de datos, ni crear archivos `.env`.

> **Antes de empezar, abrí Docker Desktop** y esperá a que diga **"Engine running"**. Si no está abierto,
> `docker compose` falla con un error como `open //./pipe/dockerDesktopLinuxEngine: The system cannot
> find the file specified`. En Windows, la primera instalación de Docker Desktop puede pedir reiniciar.

```bash
# 1. Clonar los dos repos UNO AL LADO DEL OTRO, en una carpeta nueva
mkdir search-service && cd search-service
git clone https://github.com/chalo992/search-service-back.git
git clone https://github.com/chalo992/search-service-front.git

# 2. Levantar todo (la primera vez tarda unos minutos: construye las imágenes)
cd search-service-back
docker compose up --build
```

Queda funcionando:

| Qué | Dónde |
|---|---|
| Front (web) | http://localhost:3001 |
| Gateway / API | http://localhost (Swagger de sites-api en `/api`, de search-api en `/search-docs`) |
| Réplicas sueltas (sin balanceo) | sites-api-1 en http://localhost:81, search-api-1 en http://localhost:82 |

- **Base de datos**: el stack trae su propio MongoDB (servicio `mongo`, replica set de un nodo porque
  el crawler y el chat usan Change Streams). Arranca vacío y los datos quedan en el volumen `mongo-data`.
- **Login**: entrar con Google desde http://localhost:3001. La cuenta se crea sola con rol **user**.
  La primera vez Auth0 puede mostrar una pantalla "Authorize App": aceptarla.
- Los puertos **80, 81, 82 y 3001** tienen que estar libres.

**3. Hacerse administrador** (para cargar sitios). Primero iniciar sesión una vez en la web, y después:

```bash
docker compose exec sites-api-1 node scripts/set-role.js tu-email@gmail.com admin
```

Recargar la página: aparece el panel de administración (Todos los sitios, Usuarios, Mensajes).

Para frenar todo: `docker compose down` (agregar `-v` para borrar también la base de datos).

**Opcional (`.env`)**: con `cp .env.example .env` se pueden cambiar los valores por defecto, por
ejemplo `MONGODB_URI` para usar MongoDB Atlas en lugar de la base local, o `FRONT_DIR` si el repo
del front no está en `../search-service-front`.

### Desarrollo sin Docker

Necesita Node 22 y un MongoDB con replica set (por ejemplo Atlas):

```bash
npm install
cp .env.example .env      # completar MONGODB_URI
npm run start:dev         # http://localhost:3000 — Swagger en /api
npm test
npm run set-role -- tu-email@gmail.com admin   # después de haber iniciado sesión una vez
```

Para correr un microservicio suelto: `npm run build` y después `npm run start:sites-api`,
`start:search-api` o `start:crawler-worker`. El front se levanta aparte con `npm run dev`
(ver su README).

### Despliegue en Coolify

`docker-compose.coolify.yml` es la versión para el servidor de la cátedra: sin puertos publicados
(el dominio se asigna al servicio `gateway`), con MongoDB dentro del stack y el front como otro recurso
(Dockerfile del repo del front, puerto 3001, variables `NEXT_PUBLIC_*` como variables de build).

## Flujo

1. **Login SSO**: el frontend obtiene un access token de Auth0 (login con Google) y lo manda como
   `Authorization: Bearer <token>`. La cuenta se crea sola en el primer request.
2. **API Key**: `POST /accounts/me/api-key` genera un UUID (se muestra una sola vez; en la base queda su hash).
3. **Sitios** (solo admin): `POST /sites` con `name`, `url`, `depth`, `frequency` (minutos), `extractorScript`,
   opcionalmente `pageResolverScript` y `owner` (la cuenta del usuario a la que se asigna).
4. **Job de crawling**: cada sitio tiene su propio timer según su `frequency`. Al darlo de alta se crawlea
   enseguida y después cada `frequency` minutos. Si se modifica la frecuencia, se reprograma con la nueva
   (contando desde la última ejecución), y si se desactiva o se borra, se cancela. Los cambios hechos en sites-api
   le llegan al crawler-worker por un Change Stream de MongoDB. Cada ejecución recorre el sitio por niveles hasta `depth` y
   guarda un **Snapshot** con sus **Documents**. `POST /sites/:id/crawl` fuerza una ejecución inmediata.
5. **Navegar las fotos**: `GET /sites/:id/snapshots` → `GET /snapshots/:id` → `GET /snapshots/:id/documents`.
6. **Buscar** (para integrar en otros sitios):

```http
GET /search?q=palabra1+palabra2
Authorization: <API Key generada>
```

Usa el índice `$text` de MongoDB sobre `name`, `title`, `description` y todo el texto extraído.
Por defecto busca en el último snapshot de cada sitio (`allSnapshots=true` para buscar en todos).
`"frase exacta"` entre comillas busca la frase completa.

## Snippets

Dentro de los scripts están disponibles `cheerio`, `URL` y `console`.

```js
function extract(request, response) {
  let $ = response.$;               // o cheerio.load(response.body)
  return [{
    name: $('title').text(),
    url: request.url,
    description: $('meta[property="og:description"]').attr('content')
      || $('meta[name="description"]').attr('content') || $('p').text()
  }];
}

function pageResolver(request, response) {
  let $ = response.$;
  var links = [];
  $('a').each(function () { links.push(this.href); });
  return links;                      // URLs relativas se resuelven solas
}
```

- `request`: `{ url, depth, site: { name, url } }`
- `response`: `{ url, status, headers, body, $ }`

Los scripts corren en `node:vm` con timeout (`SCRIPT_TIMEOUT_MS`). `vm` aísla variables y corta loops
infinitos, pero no es un sandbox de seguridad fuerte: solo usuarios autenticados pueden registrar scripts.

## Configurar Auth0

1. Crear una **API** (Identifier = `AUTH0_AUDIENCE`, algoritmo RS256).
2. Crear una **Single Page Application** para el frontend y habilitar la conexión **google-oauth2**.
3. En el frontend pedir el token con `audience = AUTH0_AUDIENCE`.
4. (Opcional) Una Action *post-login* que agregue `email`/`name`/`picture` como claims con namespace
   (`AUTH0_CLAIMS_NAMESPACE`) para que el backend los guarde en la cuenta.

## Roles: usuario y administrador

Cada cuenta (colección `accounts`) tiene un campo `role`:

| Rol | Quién | Qué puede hacer |
|---|---|---|
| `user` | Cualquiera que se registra o inicia sesión desde la app (es el valor por defecto) | **Ver** los sitios que el admin le asignó, sus snapshots y documentos; buscar y gestionar su API Key |
| `admin` | Solo se asigna **desde la base de datos** | **Crear** sitios y asignarlos a un usuario (`owner` en `POST /sites`), editarlos/reasignarlos, pausarlos, crawlearlos y eliminarlos; métricas globales y habilitar/deshabilitar cuentas |

**Cómo decide el sistema:** Auth0 solo identifica a la persona (el `sub` del token). En cada request el back
busca esa cuenta en Mongo y usa su `role`; el rol nunca viene del token ni del front. Las cuentas nuevas se
crean siempre con `role: "user"` y ningún endpoint permite cambiarlo. Los endpoints `/admin/*` están
protegidos con `@Roles(Role.ADMIN)` (responden **403** a un usuario normal).

**Dar de alta un admin** (la persona tiene que haber iniciado sesión al menos una vez):

```bash
npm run set-role -- email@ejemplo.com admin   # o "user" para quitarle el rol
```

o directamente en MongoDB (Atlas → Browse Collections → `accounts`, o mongosh):

```js
db.accounts.updateOne({ email: "email@ejemplo.com" }, { $set: { role: "admin" } })
```

El email se completa solo en el primer login (el back lo pide a Auth0 vía `/userinfo`).

Escritura de sitios (`POST/PUT/DELETE /sites`, `POST /sites/preview`, `POST /sites/:id/crawl`) y de documentos es solo para admin.

Endpoints de administración: `GET /admin/stats`, `GET /admin/accounts`, `PATCH /admin/accounts/:id/status`
(`{ "disabled": true }`), `GET /admin/sites`. Para ver o editar el sitio de otro usuario el admin usa los
mismos `/sites/:id` y `/snapshots/:id`. Una cuenta deshabilitada recibe 403 en la app y en su API Key.

## Chat en tiempo real (usuario ↔ administradores)

Cada usuario tiene una conversación con los administradores (cualquier admin puede responder),
pensada para que pida los sitios que quiere tener en su cuenta.

- **Enviar / leer:** REST. Usuario: `GET /chat/me`, `POST /chat/me/messages`, `POST /chat/me/read`.
  Admin: `GET /chat/conversations`, `POST /chat/conversations` (`{ userId }`), `GET /chat/conversations/:id`,
  `POST /chat/conversations/:id/messages`, `POST /chat/conversations/:id/read`. Ambos: `GET /chat/unread`.
- **Recibir en vivo:** `GET /chat/stream` (Server-Sent Events). El usuario recibe solo su conversación; el admin, todas.
- **Cluster:** cada nodo escucha las colecciones `messages` y `conversations` con Change Streams de MongoDB
  (Atlas los soporta), así un mensaje enviado por el nodo 1 llega a quien esté conectado al nodo 3 sin Redis.
  En `nginx/nginx.conf` la ruta `/chat/stream` tiene buffering desactivado y timeout largo.
- Variables opcionales: `CHAT_CHANGE_STREAMS=false` (solo eventos en memoria, para Mongo sin replica set),
  `CHAT_HEARTBEAT_SECONDS` (por defecto 25).

## Endpoints

| Método | Ruta | Auth |
|---|---|---|
| GET | `/`, `/whoami` | pública |
| GET | `/accounts/me` | JWT |
| POST / DELETE | `/accounts/me/api-key` | JWT |
| CRUD | `/sites`, `/sites/:id` | JWT |
| POST | `/sites/preview` (prueba los scripts contra una URL, sin guardar) | JWT |
| POST | `/sites/:id/crawl` | JWT |
| GET | `/sites/:siteId/snapshots` | JWT |
| GET | `/snapshots/:id`, `/snapshots/:id/documents` | JWT |
| CRUD | `/documents` | JWT |
| GET | `/search?q=...` | API Key |
