<div align="center">

# practicas-unileon-2026

**Proyecto I+D para diseñar y desarrollar un gestor documental**

![Docker](https://img.shields.io/badge/Docker_Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python_3.12-3776AB?style=for-the-badge&logo=python&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)

[Arquitectura](#arquitectura) · [Puesta en marcha](#puesta-en-marcha) · [Uso](#uso) · [Servidor](#despliegue-en-el-servidor) · [API](#api) · [Cómo funciona](#cómo-funciona-por-dentro) · [Desarrollo](#desarrollo-y-tests) · [Problemas](#problemas-frecuentes)

</div>

---

> [!NOTE]
> **Primera entrega:** el entorno en dos contenedores Docker con una aplicación web mínima
> (login y home con logout) cuyo usuario vive en la base de datos.
>
> **Issue #4:** logo en el login, recuperación de contraseña por correo y captcha anti-bot.
>
> **Issue #5:** menú de la aplicación y gestión de roles, solo para el administrador.
>
> **Issue #6:** gestión de usuarios (alta con contraseña por correo, edición, borrado en lote y
> sus roles), solo para el administrador.
>
> **Issue #7:** gestión de proyectos y de sus documentos adjuntos (hoy los ven todos los usuarios con
> sesión; ver «Permisos»).
>
> **Asistente IA, fase 1:** cada documento subido se lee (Docling), se trocea y se vectoriza
> (bge-m3 en Ollama) en segundo plano; la ficha del proyecto muestra su estado y la página
> «Buscador» permite probar la búsqueda por significado y por palabras, con un resumen de la IA
> (Gemma) que cita los trozos encontrados.
>
> **Validaciones de contenido:** cada proyecto tiene una lista de cosas que tienen que aparecer en
> sus documentos (patrones de texto, un mínimo de apariciones o preguntas a la IA) con su ✅/❌, los
> documentos donde aparecen y un resumen de la IA. Los tipos de validación no están fijos en el
> código (catálogo en `api/app/validadores/`) y las **plantillas** («Proyecto de red») se copian a
> los proyectos del mismo tipo.
>
> **Permisos:** cualquier usuario con sesión ve proyectos, documentos y validaciones, ejecuta
> validaciones y busca; crear, editar, borrar, las plantillas, los usuarios y los roles son solo del
> administrador.
>
> **Navegación:** la pantalla principal es Proyectos; el menú tiene Proyectos y Buscador, y el
> desplegable de la cuenta (arriba a la derecha) Usuarios, Roles, Plantillas y Cerrar sesión.

## Arquitectura

```mermaid
flowchart LR
    nav(["Navegador"])
    clientebd(["Cliente de bbdd"])
    sshc(["Cliente SSH"])

    subgraph docker["Docker Compose · red interna"]
        direction LR
        subgraph web["web"]
            spa["React compilado"]
            api["FastAPI · /api/*"]
        end
        subgraph db["db"]
            pg[("PostgreSQL 16 + pgvector")]
            sshd["OpenSSH"]
        end
        docling["docling"]
        indexador["indexador"]
        api -- "db:5432" --> pg
        indexador -- "db:5432" --> pg
        indexador -- "docling:5001" --> docling
    end
    ollama(["Ollama · bge-m3 + gemma4:e2b<br/>(servidor, por túnel SSH)"])

    nav -- ":80" --> web
    clientebd -- ":1521" --> pg
    sshc -- ":22" --> sshd
    indexador -.-> ollama
    api -.-> ollama

    classDef webC fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    classDef dbC fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ext fill:#fef3c7,stroke:#d97706,color:#78350f
    class spa,api,docling,indexador webC
    class pg,sshd dbC
    class nav,clientebd,sshc,ollama ext
```

| Contenedor | Contenido | Puertos publicados |
|---|---|---|
| `web` | FastAPI sirve la API (`/api/*`) y el frontend React compilado. | `80` |
| `db` | PostgreSQL 16 con pgvector + OpenSSH. Al arrancar crea las tablas si no existen. | `1521` → 5432 (Postgres), `22` (SSH) |
| `docling` | [docling-serve](https://github.com/docling-project/docling-serve) (CPU): lee y trocea los documentos. | ninguno |
| `indexador` | Indexa en segundo plano los documentos subidos (ver [`indexador/README.md`](indexador/README.md)). | ninguno |

Ollama (embeddings con `bge-m3`) **no** es un contenedor del proyecto: está en el servidor de la
universidad. En desarrollo, `indexador` y `web` llegan a él por un túnel SSH abierto en el
ordenador (ver «Asistente IA» en [Uso](#uso)); en el servidor, directamente (ver
[Despliegue en el servidor](#despliegue-en-el-servidor)).

> [!IMPORTANT]
> Ningún otro puerto queda expuesto. La web llega a la bbdd por la **red interna** de Docker
> (`db:5432`), que no es accesible desde fuera.

## Puesta en marcha

**Requisitos:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (o Docker Engine + Compose v2).

> **¿Primera vez?** La guía [INSTALACION.md](INSTALACION.md) lo cuenta paso a paso desde cero:
> requisitos, `.env`, Ollama en local o por túnel, arranque, comprobaciones y primer uso.

```bash
git clone https://github.com/rubenrodriguezcds/practicas-unileon-2026.git
cd practicas-unileon-2026
cp .env.example .env          # y cambia los valores (ver abajo)
docker compose up -d --build
docker compose ps             # db (healthy) y web (Up)
```

> [!TIP]
> Abre **http://localhost/login** (puerto 80, el de la web por defecto) e inicia sesión con el
> usuario `admin` y la contraseña que pusiste en `APP_ADMIN_PASSWORD`.

### Variables de entorno (`.env`)

| Variable | Para qué |
|---|---|
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Base de datos y credenciales de Postgres (las usan `db` y `web`) |
| `SSH_USER`, `SSH_PASSWORD` | Usuario para entrar por SSH al contenedor `db` |
| `APP_ADMIN_PASSWORD` | Contraseña del usuario `admin` de la aplicación web. Se crea al inicializar la bbdd: para cambiarla después hay que recrearla (`docker compose down -v`) |
| `APP_SECRET` | Firma de la cookie de sesión. **Mínimo 32 caracteres** o la web no arranca |
| `APP_ADMIN_EMAIL` | Email del `admin`, a donde llega su contraseña nueva si la resetea. La API se lo pone al arrancar si aún no tiene |
| `ALTCHA_HMAC_KEY` | Clave con la que la API firma los retos del captcha. **Mínimo 32 caracteres** o la web no arranca |
| `ALTCHA_ENABLED` | `false` desactiva el captcha (solo tests o desarrollo; la API lo avisa en el log). Por defecto `true` |
| `RESET_MAX_POR_HORA` | Reseteos de contraseña permitidos por hora, por usuario y por IP. Por defecto `5` |
| `DOCUMENTO_MAX_MB` | Tamaño máximo de cada documento adjunto a un proyecto, en MB. Por defecto `50` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Servidor de correo para el reseteo. **Vacío = modo log** (ver aviso abajo) |
| `SMTP_TLS` | `starttls` (puerto 587, Brevo y Gmail; por defecto), `ssl` (465) o `none` |
| `OLLAMA_URL` | Dónde está Ollama (embeddings del asistente). En desarrollo, el túnel SSH al servidor: `http://host.docker.internal:11435` (por defecto); con Ollama en la misma máquina que Docker, como en el servidor, `http://host.docker.internal:11434` (`localhost` no sirve: dentro de un contenedor es el propio contenedor; ver [INSTALACION.md](INSTALACION.md) y [Despliegue](#despliegue-en-el-servidor)) |
| `EMBEDDINGS_MODELO` | Modelo de embeddings en Ollama. Por defecto `bge-m3` (1024 dimensiones, el tamaño de la tabla) |
| `CHAT_MODELO` | Modelo de chat en Ollama para el resumen con IA del buscador y las validaciones con IA. Por defecto `gemma4:e2b` |
| `VALIDACION_UMBRAL` | Parecido mínimo (0-1) para que un trozo se le pase a la IA en una validación de tipo pregunta. Por defecto `0.35` (bajo a propósito: solo descarta lo claramente ajeno) |
| `INDEXADOR_MAX_INTENTOS`, `INDEXADOR_COLGADO_MIN`, `INDEXADOR_ESPERA_S` | Ajuste fino del indexador (opcionales): fallos seguidos antes de dejar un documento en «error» (`3`), minutos tras los que un «procesando» se da por colgado (`30`) y pausa sin trabajo en segundos (`5`) |
| `E2E_PASSWORD` | Solo para los tests de Selenium (`e2e/`): contraseña con la que entran si la del admin ya no es `APP_ADMIN_PASSWORD`. Ver [e2e/README.md](e2e/README.md) |

Para generar un `APP_SECRET` o un `ALTCHA_HMAC_KEY`:

```bash
python -c "import secrets;print(secrets.token_hex(32))"
```

> [!CAUTION]
> El `.env` contiene secretos y **no se sube nunca** al repositorio (está en `.gitignore`).

> [!WARNING]
> **Modo log del correo, solo para desarrollo.** Con `SMTP_HOST` vacío los correos no se
> envían: se escriben en `docker compose logs web` **con la contraseña nueva en claro**. En
> cualquier entorno compartido hay que configurar un servidor SMTP. El proyecto usa
> [Brevo](https://www.brevo.com) (gratis, sin dominio propio): `SMTP_HOST=smtp-relay.brevo.com`,
> `SMTP_PORT=587`, `SMTP_TLS=starttls`, el login y la clave SMTP de Brevo en `SMTP_USER` y
> `SMTP_PASSWORD`, y en `SMTP_FROM` el remitente verificado en Brevo. Gmail con contraseña de
> aplicación también funciona; Outlook.com personal no (Microsoft exige OAuth2).

> [!NOTE]
> El captcha ([ALTCHA](https://altcha.org)) es open source y lo sirve la propia API: **no
> necesita ninguna cuenta externa** (ni Google ni Cloudflare), solo la clave `ALTCHA_HMAC_KEY`.

## Uso

| Qué | Cómo |
|---|---|
| Aplicación web | http://localhost/login |
| Recuperar contraseña | http://localhost/reset-password (o «¿Olvidaste tu contraseña?» en el login) |
| Pantalla principal | http://localhost/proyectos (al entrar se abre Proyectos) |
| Proyectos y documentos | http://localhost/proyectos (o «Proyectos» en el menú). Todos los usuarios los ven; solo el administrador crea, edita, sube y borra |
| Validaciones de un proyecto | Sección «Validación» de la ficha del proyecto: añadir, «Validar todo», «Copiar de una plantilla»; las de IA necesitan el túnel a Ollama |
| Buscador del asistente | http://localhost/buscador (o «Buscador» en el menú); necesita el túnel a Ollama |
| Gestión de usuarios (solo administrador) | http://localhost/usuarios (o desplegable de la cuenta → «Usuarios») |
| Gestión de roles (solo administrador) | http://localhost/roles (o desplegable de la cuenta → «Roles») |
| Plantillas de validaciones (solo administrador) | http://localhost/plantillas (o desplegable de la cuenta → «Plantillas») |
| Ver lo indexado | Columna «Asistente» en la ficha del proyecto, o en la bbdd: `SELECT documento_id, orden, titulos, paginas, left(texto, 80) FROM fragmentos;` |
| Estado de la API | http://localhost/api/health |
| Documentación de la API | http://localhost/api/docs |
| Consultar la bbdd | `docker compose exec db psql -U gestor -d gestor` (ya incluido), o cualquier cliente de PostgreSQL (DBeaver, pgAdmin…) con host `localhost` y puerto `1521` |
| SSH al contenedor de bbdd | `ssh -p 22 <SSH_USER>@localhost` |
| Ver logs | `docker compose logs -f web` / `docker compose logs -f db` / `docker compose logs -f indexador` |
| Parar (conserva los datos) | `docker compose down` |
| Parar y borrar la bbdd | `docker compose down -v` (al volver a arrancar se recrean las tablas) |

> [!IMPORTANT]
> **Asistente IA:** los embeddings los calcula Ollama en el servidor de la universidad. Antes de
> subir documentos o buscar, con la VPN conectada, abre el túnel en otra terminal y déjalo abierto:
>
> ```bash
> ssh -N -o ServerAliveInterval=15 -L 11435:172.17.0.1:11434 <usuario>@<ip del servidor>
> ```
>
> Sin él, los documentos quedan en «Error: Ollama no responde…» (se reintentan solos al abrirlo)
> y el buscador responde 503. `172.17.0.1` (y no `localhost`) porque en el servidor Ollama escucha
> en la red de Docker, para que lleguen también los contenedores de la app desplegada (ver
> [Despliegue en el servidor](#despliegue-en-el-servidor)). `ServerAliveInterval` evita que la
> conexión se corte sola.

## Despliegue en el servidor

La app también está instalada en el servidor de la universidad (máquina virtual con Ubuntu 26.04,
8 núcleos y 15 GB de RAM, sin GPU, accesible solo con la VPN). Es **el mismo `docker compose`**
que en desarrollo; solo cambian el `.env` y un fichero de compose propio del servidor. Ollama
corre en la misma máquina como servicio del sistema (`systemd`), fuera de Docker.

```mermaid
flowchart LR
    pc(["Tu ordenador<br/>(navegador)"]) -->|"VPN + túnel SSH :8080"| web
    subgraph srv["Servidor (Ubuntu 26.04)"]
        subgraph dk["docker compose"]
            web["web :80"] --> db[("db")]
            idx["indexador"] --> db
            idx --> doc["docling"]
        end
        oll(["Ollama · 172.17.0.1:11434<br/>bge-m3 · gemma4:e2b"])
        web -->|host.docker.internal| oll
        idx -->|host.docker.internal| oll
    end
```

> [!NOTE]
> En los comandos, `<usuario>@<ip del servidor>` son los datos de acceso que da el tutor; no se
> escriben en el repositorio.

### Usarla

Con la VPN conectada, se entra por un túnel SSH. Abrir directamente `http://<ip del servidor>/login`
**no sirve**: la página carga, pero el captcha da «Falló la verificación», porque necesita un
contexto seguro del navegador (HTTPS o `localhost`). El túnel, además, cifra el tráfico:

```bash
ssh -N -o ServerAliveInterval=15 -L 8080:localhost:80 <usuario>@<ip del servidor>
```

y abrir **http://localhost:8080/login**. Los dos túneles (Ollama para la app de tu ordenador y la web
del servidor) caben en un solo comando con dos `-L`. Cada instalación tiene **su propia base de
datos**: lo que subas en una no aparece en la otra.

### Instalación desde cero

Todos los comandos se ejecutan en el servidor (`ssh <usuario>@<ip del servidor>`). El usuario
necesita `sudo`. Es el caso concreto de nuestro servidor; la guía general, para cualquier
máquina, es [INSTALACION.md](INSTALACION.md).

<details>
<summary><b>1. Comprobar la máquina</b> (solo mira, no cambia nada)</summary>

```bash
lsb_release -ds; nproc; free -h; df -h /     # sistema, núcleos, RAM y disco
id                                            # ¿está en el grupo sudo?
ss -tlnp | grep -E ':(22|80|1521|11434)\b'    # puertos ocupados
systemctl status ollama --no-pager; ollama list
```

Lo que se encontró: el `22` es del SSH del propio servidor (por eso el SSH del contenedor `db` va
en otro puerto, paso 5), el `80` y el `1521` estaban libres y Ollama escuchaba solo en `127.0.0.1`
(paso 4).

</details>

<details>
<summary><b>2. Instalar Docker y git</b></summary>

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 docker-buildx git
sudo systemctl enable --now docker       # arranca ahora y en cada encendido
sudo usermod -aG docker $USER            # usar docker sin sudo
exit                                     # y volver a entrar por ssh: los grupos se leen al iniciar sesión
docker run --rm hello-world              # debe decir «Hello from Docker!»
```

- Paquetes de Ubuntu y no los del repositorio de Docker, que puede no tener aún Ubuntu 26.04.
  Probado con Docker 29.1, Compose 2.40 y git 2.53.
- `git` solo descarga: el repositorio es público y no hace falta cuenta.
- Estar en el grupo `docker` equivale a ser administrador de la máquina (aceptable en un servidor
  de pruebas).

</details>

<details>
<summary><b>3. Bajar el código y crear el <code>.env</code></b></summary>

```bash
cd ~
git clone https://github.com/rubenrodriguezcds/practicas-unileon-2026.git
cd practicas-unileon-2026
cp .env.example .env
for v in POSTGRES_PASSWORD SSH_PASSWORD APP_ADMIN_PASSWORD; do echo "$v=$(openssl rand -hex 16)"; done
for v in APP_SECRET ALTCHA_HMAC_KEY; do echo "$v=$(openssl rand -hex 32)"; done
nano .env
```

Los `openssl` imprimen secretos aleatorios (en hexadecimal: sin `$`, `#` ni comillas, que darían
problemas en el `.env`). Cambia en el `.env`:

| Variable | Valor en el servidor |
|---|---|
| `POSTGRES_PASSWORD`, `SSH_PASSWORD`, `APP_ADMIN_PASSWORD`, `APP_SECRET`, `ALTCHA_HMAC_KEY` | Los generados (distintos de los de desarrollo) |
| `APP_ADMIN_EMAIL` | El correo de quien administre la app (le llega el reseteo de contraseña del `admin`) |
| `SMTP_*` | Los del servidor de correo (Brevo). Sin correo no se pueden crear usuarios |
| `OLLAMA_URL` | `http://host.docker.internal:11434`: Ollama está en la misma máquina (sin túnel). `localhost` **no** sirve: dentro de un contenedor es el propio contenedor |
| `ALTCHA_ENABLED` | `true` (como viene) |

Comprueba: `grep -c cambia-esto .env` debe dar `0`.

</details>

<details>
<summary><b>4. Que los contenedores lleguen a Ollama</b></summary>

Ollama escuchaba solo en `127.0.0.1` («solo desde el propio servidor») y los contenedores, que
tienen su propia red, no lo alcanzan. Se le hace escuchar en `172.17.0.1`, la dirección del
servidor en la red de Docker (`ip -4 addr show docker0`), que es a donde apunta
`host.docker.internal` desde los contenedores. Así no queda expuesto a la red de la universidad
(Ollama no tiene contraseña).

```bash
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/escuchar.conf <<'EOF'
[Service]
Environment="OLLAMA_HOST=172.17.0.1:11434"
EOF
cat /etc/systemd/system/ollama.service.d/escuchar.conf   # deben salir las dos líneas
sudo systemctl daemon-reload
sudo systemctl restart ollama
curl -s 172.17.0.1:11434/api/version                      # debe dar la versión
```

- Desde entonces, en el servidor: `OLLAMA_HOST=172.17.0.1:11434 ollama list`, y el túnel de
  desarrollo apunta a `172.17.0.1:11434` (ver [Uso](#uso)).
- Si Ollama arranca antes que Docker tras un reinicio, la dirección aún no existe: su servicio
  tiene `Restart=always` y lo reintenta hasta que Docker la crea.
- Deshacer: `sudo rm` del fichero, `daemon-reload` y `restart ollama`.

</details>

<details>
<summary><b>5. Puertos y reinicios: <code>docker-compose.override.yml</code></b></summary>

`docker-compose.yml` publica el SSH del contenedor `db` en el `22`, que en el servidor ya usa su
propio SSH. En vez de tocar ese fichero (daría conflictos en cada `git pull`), se crea un
`docker-compose.override.yml`, que `docker compose` lee y mezcla solo:

```bash
cat > docker-compose.override.yml <<'EOF'
services:
  db:
    restart: unless-stopped
    ports: !override
      - "1521:5432"
      - "2222:22"
  web:
    restart: unless-stopped
EOF
echo docker-compose.override.yml >> .git/info/exclude     # que git lo ignore solo en el servidor
docker compose config | grep -E "published|target"       # no debe quedar ningún published "22"
```

- `!override` sustituye la lista de puertos en vez de sumarse (Compose 2.24 o superior).
- `restart: unless-stopped`: `db` y `web` vuelven solos si se reinicia el servidor (`docling` e
  `indexador` ya lo tienen).
- Para que Postgres y el SSH de `db` no queden abiertos a la red (no hace falta: se llega por
  túnel), se pueden publicar solo en local: `"127.0.0.1:1521:5432"` y `"127.0.0.1:2222:22"`.

</details>

<details>
<summary><b>6. Arrancar y comprobar</b></summary>

```bash
docker compose up -d --build       # la primera vez tarda: la imagen de Docling pesa varios GB
docker compose ps                  # db y docling «healthy»; web e indexador «Up»
curl -s localhost/api/health       # {"status":"ok"}
curl -s localhost/api/captcha/estado   # {"activo":true}
docker compose exec web python -c "import os,urllib.request;print(urllib.request.urlopen(os.environ['OLLAMA_URL']+'/api/version').read())"
```

El último comprueba que **desde dentro de un contenedor** se llega a Ollama (si falla, revisa el
paso 4). Después entra como `admin` con el `APP_ADMIN_PASSWORD` del `.env` y cambia su email en
Usuarios si hace falta.

</details>

Comprobado el 4-12-2026, desde un ordenador por el túnel y con el captcha activo: login, crear un
proyecto, subir un `.docx` (indexado en ~20 s), buscador con resumen de la IA (~50 s) y
validaciones de patrón y de IA (~15 s cada una).

### Mantenimiento

| Qué | Cómo (en el servidor, en `~/practicas-unileon-2026`) |
|---|---|
| Actualizar a lo último de `main` | `git pull && docker compose up -d --build`. Las migraciones de la bbdd se aplican solas al arrancar la API. Si llegan variables nuevas, añádelas al `.env` (compáralo con `.env.example`) |
| Ver el estado | `docker compose ps` · `docker stats --no-stream` (RAM y CPU) |
| Ver los logs | `docker compose logs -f web` (o `indexador`, `db`, `docling`) |
| Parar sin borrar nada | `docker compose stop`. **Ojo:** así queda parada hasta un `docker compose up -d`; ni siquiera vuelve al reiniciar el servidor |
| Volver a arrancar | `docker compose up -d` |
| Copia de seguridad (incluye documentos y vectores) | `mkdir -p ~/backups && docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > ~/backups/gestor-$(date +%F).dump` |
| Traer la copia a tu ordenador | `scp <usuario>@<ip del servidor>:~/backups/gestor-<fecha>.dump .` |

> [!CAUTION]
> **Nunca `docker compose down -v` en el servidor:** la `-v` borra la base de datos con todos los
> proyectos y documentos. `APP_ADMIN_PASSWORD` solo se aplica al crear la bbdd; con datos, la
> contraseña del `admin` se cambia con «¿Olvidaste tu contraseña?».

Los tests de Selenium se pueden lanzar contra el servidor desde un ordenador, por el túnel del
8080 (`E2E_URL=http://localhost:8080` y `E2E_PASSWORD`), pero necesitan el captcha apagado en el
servidor (`ALTCHA_ENABLED=false` y `docker compose up -d web`) y borran todo lo que empiece por
`e2e-`: hazlo cuando no lo esté usando nadie y vuelve a encender el captcha al terminar.

| Síntoma | Causa y arreglo |
|---|---|
| La web no abre (conexión rechazada) | La app está parada: `docker compose ps -a` muestra los contenedores en `Exited`. Arráncala con `docker compose up -d` |
| `permission denied … docker.sock` | La sesión no tiene el grupo `docker`: sal y vuelve a entrar por SSH |
| `db` no arranca: `address already in use` en el 22 | Falta el `docker-compose.override.yml` (paso 5) |
| Indexado en «Error: Ollama no responde» o buscador con 502/503 | Los contenedores no llegan a Ollama: paso 4 y la comprobación del paso 6 |
| En tu ordenador falla la IA con el túnel abierto (`curl localhost:11435/api/version` corta la conexión) | El túnel apunta a `localhost:11434`: cámbialo a `172.17.0.1:11434` |
| Crear un usuario da 502 | Falla el correo: revisa `SMTP_*` y `docker compose logs --tail 50 web`. Que el servidor sale al 587: `timeout 5 bash -c '</dev/tcp/smtp-relay.brevo.com/587' && echo ok` |

## API

| Método | Ruta | Respuesta |
|---|---|---|
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/auth/login` `{"username","password","altcha"}` | 200 `{"username","es_admin"}` + cookie de sesión · 400 captcha no válido · 401 si las credenciales no son válidas |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/auth/reset` `{"username","altcha"}` | 202 siempre con el mismo mensaje · 400 captcha no válido · 429 demasiados intentos |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/captcha` | 200 reto del captcha (caduca en 5 minutos) |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/captcha/estado` | 200 `{"activo"}`: si el captcha está activo (con `ALTCHA_ENABLED=false` la web no muestra el widget) |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/auth/logout` | 204 |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/auth/me` | 200 `{"username","es_admin"}` · 401 sin sesión |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/health` | 200 `{"status":"ok"}` |

**Roles** (solo administrador: 401 sin sesión, **403** si el usuario no es administrador):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/roles` | 200 lista de roles por nombre, con `num_usuarios` |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/roles` `{"nombre","descripcion"}` | 201 rol creado · 409 nombre repetido |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/roles/{id}` `{"nombre","descripcion"}` | 200 rol editado · 404 · 409 nombre repetido |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/roles/{id}` | 204 · 404 · 409 si algún usuario tiene el rol |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/roles/{id}/usuarios` | 200 usuarios que tienen el rol · 404 |

**Usuarios** (solo administrador: 401 sin sesión, **403** si el usuario no es administrador):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/usuarios` | 200 lista de usuarios por nombre, con `num_roles` |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/usuarios/{id}` | 200 usuario con sus `roles` · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/usuarios` `{"username","email","es_admin"}` | 201 usuario (la contraseña le llega por correo) · 409 nombre repetido · 502 no salió el correo (no se crea) |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/usuarios/{id}` `{"username","email","es_admin"}` | 200 usuario · 404 · 409 nombre repetido o quitarse el propio permiso |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/usuarios/{id}` | 204 · 404 · 409 si es uno mismo |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/usuarios/borrar` `{"ids"}` | 200 `{"borrados"}` · 409 si incluye a uno mismo (no borra ninguno) |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/usuarios/{id}/roles/{rol_id}` | 204 asocia el rol · 404 usuario o rol inexistente |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/usuarios/{id}/roles/{rol_id}` | 204 quita el rol |

**Proyectos y documentos** (401 sin sesión; los GET, cualquier usuario; POST, PUT y DELETE, **403** si no es administrador):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/proyectos` | 200 lista de proyectos por nombre, con `num_documentos` |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/proyectos` `{"nombre","tipo","descripcion"}` | 201 proyecto creado · 409 nombre repetido |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/proyectos/{id}` | 200 proyecto con sus documentos (`id`, `nombre`, `tamano`, `visible`, `indexado` con el estado del asistente) · 404 |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/proyectos/{id}` `{"nombre","tipo","descripcion"}` | 200 proyecto editado · 404 · 409 nombre repetido |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/proyectos/{id}` | 204 (borra también sus documentos) · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/proyectos/{id}/documentos` (multipart, campo `archivo`) | 201 documento · 404 · 409 nombre repetido · 411 sin `Content-Length` · 413 demasiado grande · 415 tipo no permitido · 422 vacío |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/documentos/{id}` (`?ver=1` para abrirlo en el navegador) | 200 el archivo · 404 · 303 al login si se abre desde el navegador sin sesión |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/documentos/{id}` | 204 · 404 |

**Buscador del asistente** (cualquier usuario con sesión; necesita Ollama, ver `OLLAMA_URL`):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/busqueda?q=<pregunta>&proyecto_id=<opcional>` | 200 hasta 10 trozos de más a menos parecido (`documento`, `proyecto`, `titulos`, `paginas`, `texto`, `puntuacion_vector`, `puntuacion_texto`, `puntuacion`) · 422 pregunta vacía o de más de 500 caracteres · 502 Ollama da error (p. ej. modelo no descargado) · 503 Ollama no responde |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/busqueda/resumen?q=<pregunta>&proyecto_id=<opcional>` | 200 `{"resumen", "fuentes", "encontrado"}`: párrafo de IA que cita `[1]`…`[n]`, los `n` primeros resultados de la misma búsqueda; `encontrado` es `false` si el modelo dice que no está en los documentos (la página pliega entonces los resultados) (`resumen: null` y `encontrado: false` si no hay resultados, sin llamar al modelo) · mismos 422 · 502/503 si falla Ollama |

**Validaciones de contenido** (ver, ejecutar y el catálogo, cualquier usuario con sesión; crear, editar, borrar y copiar de una plantilla, **403** si no es administrador. Los tipos y sus campos los da `GET /api/tipos-validacion`):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/tipos-validacion` | 200 los tipos disponibles (`codigo`, `nombre`, `descripcion`, `campos`) |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/proyectos/{id}/validaciones` | 200 validaciones del proyecto en orden, con su último `resultado` (`estado`, `explicacion`, `resumen`, `pruebas`) · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/proyectos/{id}/validaciones` `{"nombre","tipo","config"}` | 201 · 404 · 422 tipo desconocido, falta un campo o patrón no válido |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/validaciones/{id}` `{"nombre","tipo","config"}` | 200 (borra su resultado) · 404 · 422 |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/validaciones/{id}` | 204 · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/validaciones/{id}/ejecutar` | 200 la validación con su resultado nuevo (si Ollama falla, el resultado es «error» con el motivo) · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/proyectos/{id}/validaciones/desde-plantilla` `{"plantilla_id"}` | 201 todas las validaciones del proyecto, con las copiadas al final · 404 · 422 |

**Plantillas de validaciones** (solo administrador):

| Método | Ruta | Respuesta |
|---|---|---|
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/plantillas` | 200 por nombre, con `num_validaciones` |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/plantillas` `{"nombre","descripcion"}` | 201 · 409 nombre repetido · 422 |
| ![GET](https://img.shields.io/badge/GET-61affe?style=flat-square) | `/api/plantillas/{id}` | 200 con sus `validaciones` en orden · 404 |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) | `/api/plantillas/{id}` `{"nombre","descripcion"}` | 200 · 404 · 409 · 422 |
| ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/plantillas/{id}` | 204 (lo ya copiado a proyectos se queda) · 404 |
| ![POST](https://img.shields.io/badge/POST-49cc90?style=flat-square) | `/api/plantillas/{id}/validaciones` `{"nombre","tipo","config"}` | 201 · 404 · 422 (mismo catálogo que los proyectos) |
| ![PUT](https://img.shields.io/badge/PUT-fca130?style=flat-square) / ![DELETE](https://img.shields.io/badge/DELETE-f93e3e?style=flat-square) | `/api/plantillas/{id}/validaciones/{vid}` | 200 / 204 · 404 |

`POST /api/proyectos` admite además `plantilla_id` (opcional): el proyecto nace con una copia de
sus validaciones (422 «La plantilla no existe» sin crear el proyecto).

> [!WARNING]
> Si la base de datos no está disponible, la API responde **503** «Base de datos no disponible».

<details>
<summary><b>Flujo de inicio de sesión, paso a paso</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuario
    participant F as React
    participant A as FastAPI
    participant D as PostgreSQL

    U->>F: Abre http://localhost/login
    F->>A: GET /api/auth/me
    A-->>F: 401 (sin sesión)
    F-->>U: Pantalla de login
    U->>F: admin + contraseña + «No soy un robot»
    F->>A: GET /api/captcha
    A-->>F: reto firmado
    F->>F: resuelve el reto (~1 s)
    F->>A: POST /api/auth/login (con la solución)
    A->>D: apunta el reto como usado
    A->>D: SELECT password_hash FROM usuarios
    D-->>A: hash bcrypt
    A->>A: verifica la contraseña
    A-->>F: 200 + cookie HttpOnly
    F-->>U: Pantalla de Proyectos (nombre en el menú de la cuenta)
```

</details>

<details>
<summary><b>Recuperar la contraseña: cómo funciona y por qué así</b></summary>

1. El usuario escribe su nombre, resuelve el captcha y pulsa «Enviar contraseña nueva».
2. La API genera una contraseña aleatoria, la guarda con hash bcrypt como **pendiente** (vale
   1 hora) y la envía al email del usuario. Solo si el correo sale, se confirma en la bbdd.
3. La contraseña de siempre **sigue funcionando**. Al entrar con la nueva, la nueva pasa a ser
   la contraseña y la vieja deja de valer. Si entra con la vieja, la pendiente se descarta.

Por qué así:

- **Nadie puede dejar sin acceso a otro.** Si la contraseña cambiara al pedir el reseteo,
  bastaría saber un nombre de usuario para bloquearlo. Así, un reseteo que no pidió el dueño
  solo le genera un correo que puede ignorar.
- **No revela qué usuarios existen.** La respuesta es siempre la misma (exista o no el usuario,
  tenga o no email, falle o no el correo). Los fallos de correo quedan en el log del servidor.
- **Límite de intentos** por usuario y por IP (`RESET_MAX_POR_HORA`). Al superarlo responde 429.
- **Captcha** en el login y en el reseteo. Cada reto caduca a los 5 minutos y vale una sola vez.

</details>

<details>
<summary><b>Gestión de roles: cómo funciona y por qué así</b></summary>

- **Quién es administrador** lo dice la columna `usuarios.es_admin` (por defecto `false`; el
  `admin` del seed la tiene a `true`).
- **Solo el administrador** ve «Roles» en el desplegable de la cuenta (arriba a la derecha). Esconderla es solo comodidad: quien
  protege es la API, que comprueba `es_admin` **en la bbdd en cada petición** y responde 403 si no
  lo es. Así, quitar el permiso a alguien surte efecto en su siguiente petición.
- **Un usuario puede tener varios roles** (tabla `usuario_roles`).
- **El nombre del rol es único**: dos roles con el mismo nombre serían indistinguibles.
- **Un rol que tienen usuarios no se puede borrar** (409, indicando cuántos): borrarlo les quitaría
  el rol sin avisar. La bbdd también lo impide (`ON DELETE RESTRICT`).
- **Los roles se asignan** desde el detalle de cada usuario, en http://localhost/usuarios.

</details>

<details>
<summary><b>Gestión de usuarios: cómo funciona y por qué así</b></summary>

- **Contraseña del usuario nuevo**: la genera la API al azar y se la envía al email del usuario
  (con el mismo correo que el reseteo). El administrador nunca la conoce; por eso el email es
  obligatorio al crear. **Si el correo no sale, el usuario no se crea** (502) y el administrador lo
  ve al momento.
- **El administrador no puede borrarse a sí mismo ni quitarse su propio permiso.** Como quien hace
  los cambios siempre es un administrador, así siempre queda al menos uno.
- **Borrado en lote todo o nada respecto a uno mismo**: si la selección te incluye, no se borra
  ninguno. Borrar un usuario borra también sus roles asignados.
- **La sesión guarda el id del usuario**, no su nombre: así renombrar a alguien (o a uno mismo) no
  le cierra la sesión.
- **Nombre de usuario**: 1–50 caracteres, solo letras, números y `. _ -` (se escribe al iniciar
  sesión).

</details>

<details>
<summary><b>Gestión de proyectos y documentos: cómo funciona y por qué así</b></summary>

- **Todos los usuarios con sesión ven** proyectos y documentos («Ver», «Descargar»); **solo el
  administrador** crea, edita, sube y borra. La pantalla esconde esos botones a los demás, pero
  quien protege es la API (403).
- **El nombre del proyecto es único sin distinguir mayúsculas** («Web» y «web» chocan). Nombre,
  tipo y descripción se pueden editar; los documentos no: se borran y se suben de nuevo.
- **Borrar un proyecto borra todos sus documentos** (la bbdd lo hace sola, `ON DELETE CASCADE`).
  La pantalla avisa antes de cuántos documentos se van a borrar.
- **Los documentos se guardan dentro de Postgres** (columna `BYTEA`, el «blob» de Postgres): un
  fichero entero tal cual. Por eso hay un tamaño máximo por documento (`DOCUMENTO_MAX_MB`, 50 MB).
  Una subida que anuncia más tamaño se corta antes de leerla, para no llenar el disco.
- **Solo se admiten algunos tipos**: PDF, imágenes (`png`, `jpg`, `jpeg`, `gif`, `webp`), texto
  (`txt`, `md`, `csv`) y Office/LibreOffice (`doc`, `docx`, `xls`, `xlsx`, `ppt`, `pptx`, `odt`,
  `ods`, `odp`) y diagramas Visio (`vsdx`, `vsd`). El resto (`html`, `svg`, ejecutables…) se
  rechaza con 415.
- **«Ver» solo abre en el navegador PDF, imágenes y texto**; lo demás se descarga. Las descargas
  llevan cabeceras que impiden que un documento ejecute código con la sesión de quien lo abre.
- **En un mismo proyecto no puede haber dos documentos con el mismo nombre** (con la extensión y
  sin distinguir mayúsculas): `informe.pdf` e `informe.docx` pueden convivir.
- **Se pueden arrastrar varios archivos a la vez**: cada uno se sube por separado y muestra su
  estado, así que si uno falla los demás suben igual.

</details>

## Cómo funciona por dentro

- **Asistente IA (fase 1)**: subir un documento no cambia; el contenedor `indexador` lo coge de
  una cola en la propia Postgres (un documento sin fila en `indexado` está pendiente), lo pasa a
  PDF con LibreOffice si Docling no abre su formato, lo trocea con Docling (con su sección y sus
  páginas), añade las conexiones «A → B» de los Visio, vectoriza los trozos con bge-m3 y los
  guarda en `fragmentos` (`halfvec(1024)`). Los fallos se reintentan 3 veces y quedan en «error»
  con el motivo, visible en la ficha. El buscador combina dos rankings (por significado y por
  palabras) con RRF. Detalle en [`indexador/README.md`](indexador/README.md).
- **Validaciones de contenido**: cada una es de un tipo del catálogo (`api/app/validadores/`), que
  dice qué campos pide (se guardan en `validaciones.config`, JSON) y cómo se ejecuta sobre los
  trozos ya indexados del proyecto:
  - **Patrón de texto** y **Mínimo de apariciones**: Postgres busca la expresión regular sin
    distinguir mayúsculas ni acentos (`unaccent`). El ✅/❌ lo decide el patrón; si se cumple, la IA
    escribe un resumen corto (si la IA falla, el ✅ se queda, sin resumen).
  - **Pregunta a la IA**: se buscan los 5 trozos más parecidos (la búsqueda del buscador) y Gemma
    responde en JSON si se cumple, **citando los trozos**. Para que no apruebe sin pruebas: si ningún
    trozo pasa `VALIDACION_UMBRAL`, ❌ sin preguntarle; «sí» sin citar un trozo real, ❌.
  - El último resultado va en `validacion_resultados` y los trozos que lo prueban en
    `validacion_pruebas`. Las **plantillas** (`plantillas`, `plantilla_validaciones`) se **copian** a
    los proyectos: cambiarlas después no toca lo copiado.
  - **Añadir un tipo nuevo**: un fichero en `api/app/validadores/` con su `codigo`, `nombre`,
    `descripcion`, `campos` y `ejecutar`, y añadirlo a `TIPOS` en `__init__.py`. La bbdd y la
    pantalla no cambian: el formulario se monta con los campos que da `GET /api/tipos-validacion`.

- **Creación del modelo de datos**: los scripts de `db/init/` se ejecutan automáticamente
  la primera vez que arranca el contenedor (con el volumen vacío). Además son idempotentes
  (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), así que relanzarlos no rompe nada.
- **Migraciones**: los scripts de `db/init/` solo crean la bbdd desde cero. Para cambiar el
  esquema de una bbdd que ya tiene datos (añadir una columna, una tabla…) se añade un fichero
  `api/migrations/NNN_nombre.sql`. La API aplica al arrancar los que falten, en orden, y los
  apunta en la tabla `migraciones_aplicadas`. Así nadie tiene que borrar la bbdd para actualizar.
- **Datos persistentes** en el volumen `pgdata`: sobreviven a `docker compose down`.
- **Orden de arranque**: `web` espera a que `db` pase su *healthcheck* (`pg_isready`).
- **Contraseñas** guardadas con hash bcrypt; nunca en claro.
- **Sesión** en una cookie firmada `HttpOnly` (el JavaScript de la página no puede leerla).
- **Imagen web** en dos etapas: Node compila el frontend y la imagen final solo lleva
  Python, la API y los estáticos. Se ejecuta sin usuario root.

<details>
<summary><b>Estructura del repositorio</b></summary>

```
docker-compose.yml        Orquesta db + web + docling + indexador (+ prueba, solo con su perfil)
.env.example              Plantilla de variables
db/                       Contenedor de base de datos
  Dockerfile              postgres:16 con pgvector + openssh-server
  entrypoint.sh           Arranca sshd y luego el arranque oficial de Postgres
  init/01_schema.sql      Tabla de usuarios (el resto lo crean las migraciones de api/)
  init/02_seed.sh         Usuario admin de la web (contraseña del .env)
api/                      Backend FastAPI
  app/config.py           Configuración desde variables de entorno
  app/db.py               Conexión a Postgres y consultas
  app/migrations.py       Aplica las migraciones pendientes al arrancar
  app/security.py         Hash y verificación de contraseñas
  app/deps.py             Permisos: usuario de la sesión y exigir administrador
  app/captcha.py          Retos y verificación del captcha ALTCHA
  app/mailer.py           Envío de correo (SMTP o log)
  app/routers/auth.py     Login, logout, sesión y reseteo de contraseña
  app/routers/captcha.py  Entrega retos del captcha
  app/routers/roles.py    Gestión de roles (solo administrador)
  app/routers/usuarios.py Gestión de usuarios y de sus roles (solo administrador)
  app/routers/proyectos.py  Proyectos y documentos (ver: todos; cambiar: administrador)
  app/routers/busqueda.py Buscador del asistente: búsqueda híbrida y resumen con IA
  app/routers/validaciones.py  Validaciones de un proyecto y catálogo de tipos
  app/routers/plantillas.py    Plantillas de validaciones y copiarlas a un proyecto
  app/validadores/        Catálogo de tipos de validación (patrón, mínimo, pregunta a la IA)
  app/resumen.py          Resumen con IA encima de los resultados del buscador
  app/llm.py              Llamada al modelo de lenguaje pidiendo JSON con un esquema fijo
  app/embeddings.py       Vector de la pregunta con bge-m3 en Ollama
  app/documentos.py       Tipos de archivo permitidos y nombres de los documentos
  app/spa.py              Sirve el frontend compilado
  app/main.py             Monta la aplicación
  migrations/             Cambios de esquema (NNN_nombre.sql)
  tests/
frontend/                 Frontend React + Vite + TypeScript
  src/api/client.ts       Único punto de llamada a la API
  src/pages/              Login, ResetPassword, Roles, Usuarios y UsuarioDetalle
                          Proyectos y ProyectoDetalle (gestión de proyectos y documentos)
                          Buscador (buscador de prueba del asistente)
                          Plantillas y PlantillaDetalle (plantillas de validaciones)
  src/components/         Captcha, Logo, Marca (icono y nombre de la app) y Layout (menú y desplegable)
                          ConfirmDialog (aviso antes de borrar) y DropZone (arrastrar archivos)
                          Validaciones y FormularioValidacion (validaciones de un proyecto)
  src/App.tsx             Rutas y control de sesión
docker/web.Dockerfile     Imagen del contenedor web
indexador/                Contenedor que indexa los documentos para el asistente (ver su README)
prueba_docling/           Prueba de extracción con Docling y muestras ficticias (experimento cerrado)
e2e/                      Tests de punta a punta con Selenium contra la app levantada (ver su README)
demo/preguntar.py         Script de demostración: pregunta a los documentos y Gemma responde citando
```

</details>

> [!NOTE]
> El frontend solo llama a rutas relativas `/api/...` y la API no depende del frontend, de
> modo que más adelante se puede separar en **tres contenedores** (frontend con nginx, API y
> bbdd) cambiando solo los Dockerfiles y el compose.

## Desarrollo y tests

Un único entorno de Python para todo el repositorio, en la raíz (`.venv`), con las dependencias de
la API, el indexador y los tests e2e (`requirements-dev.txt` junta las de cada parte; los
contenedores siguen usando las suyas). Se crea una vez:

```bash
python -m venv .venv
.venv/Scripts/activate        # Windows  (Linux/Mac: source .venv/bin/activate)
pip install -r requirements-dev.txt
```

VS Code lo activa solo al abrir un terminal si se elige como intérprete (`Python: Select
Interpreter` → `.venv`). Los tests de la API no leen el `.env`: dan lo mismo con o sin él.

<details>
<summary><b>API (FastAPI)</b></summary>

```bash
cd api
pytest -q
ruff check .                  # linter
```

Para levantar la API en local: `uvicorn app.main:app --port 8000` dentro de `api/` (con las
variables de `.env` cargadas y una bbdd accesible).

</details>

<details>
<summary><b>Indexador</b></summary>

```bash
cd indexador
pytest -q                     # sin servicios reales: Docling, Ollama y la bbdd son dobles
```

</details>

<details>
<summary><b>Frontend (React + Vite)</b></summary>

```bash
cd frontend
npm ci
npm test
npm run lint
npm run build                 # comprueba los tipos y compila
npm run dev                   # http://localhost:5173, redirige /api a localhost:8000
```

</details>

<details>
<summary><b>Tests de punta a punta (Selenium)</b></summary>

Con la app levantada (`docker compose up -d`) y `ALTCHA_ENABLED=false`, prueban la app real
desde Chrome: login, proyectos, documentos, usuarios y roles, y (marca `ia`, necesita Ollama)
indexado, buscador y validaciones. Instrucciones y variables en [`e2e/README.md`](e2e/README.md).

</details>

## Problemas frecuentes

<details>
<summary><b>Los documentos se quedan en «Error: Ollama no responde…» o el buscador da 503</b></summary>

El túnel SSH al servidor está cerrado (o la VPN desconectada), o es el antiguo que apuntaba a
`localhost:11434` (ahora es `172.17.0.1:11434`). Ábrelo (ver «Asistente IA» en
[Uso](#uso)) y comprueba que responde: `curl http://localhost:11435/api/version`. Los documentos
se reintentan solos (tras 1 y 2 minutos); los que ya agotaron sus 3 intentos se vuelven a poner
en cola con:

```bash
docker compose exec db psql -U gestor -d gestor -c "DELETE FROM indexado WHERE estado = 'error';"
```

</details>

<details>
<summary><b>Docker arranca pero el login con <code>admin</code> dice «Usuario o contraseña incorrectos»</b></summary>

El usuario `admin` se crea **solo la primera vez**, cuando la base de datos está vacía. Si la
bbdd ya existía de antes (otra versión del seed u otra `APP_ADMIN_PASSWORD`), conserva la
contraseña antigua. Recréala (borra los datos):

```bash
docker compose down -v
docker compose up -d --build
```

Para comprobar qué hay: `docker compose logs db | grep 02_seed` debe mostrar que se ejecutó
`02_seed.sh`, y comprueba que entras por **http://localhost/login** (no por `:5173`).

</details>

<details>
<summary><b>El puerto 80 o el 22 ya está en uso</b></summary>

Suele ser IIS o el OpenSSH Server de Windows. Compruébalo con `netstat -ano | findstr :80`
(o `:22`) y para ese servicio, o cambia el puerto de la izquierda en `docker-compose.yml`
(p. ej. `"2222:22"`).

</details>

<details>
<summary><b>El login falla en <code>http://localhost:5173</code></b></summary>

Ese es el servidor de desarrollo de Vite (`npm run dev`) y necesita la API arrancada aparte
en el puerto 8000. La aplicación de Docker está en **http://localhost/login**.

</details>

<details>
<summary><b>El contenedor <code>web</code> no arranca (o se para nada más arrancar)</b></summary>

Mira el motivo con `docker compose logs web --tail 30` y `docker compose logs db --tail 30`:

- **`app_secret` … `at least 32 characters`**: el `APP_SECRET` del `.env` es demasiado corto.
  El de `.env.example` (`cambia-esto`) lo es a propósito, para que nadie use un secreto
  conocido. Genera uno con `python -c "import secrets;print(secrets.token_hex(32))"`.
- **`ALTCHA_HMAC_KEY debe tener al menos 32 caracteres`**: falta la clave del captcha en el
  `.env` (pasa al actualizar desde una versión anterior). Genérala igual que `APP_SECRET`.
- **`Falta APP_ADMIN_PASSWORD en el .env`** (en el log de `db`): sin esa variable la bbdd no
  arranca, y `web` espera a que `db` esté sana. Añádela y haz `docker compose down -v` y `up`.
- **`port is already allocated`**: otra cosa usa el puerto 80 (ver «El puerto 80 o el 22 ya está en uso»).

</details>

<details>
<summary><b>Cambié <code>APP_ADMIN_PASSWORD</code> o los scripts de <code>db/init/</code> y no se aplican</b></summary>

Solo se ejecutan con el volumen vacío; usa `docker compose down -v` (borra los datos). Para
cambiar el esquema sin borrar datos, añade una migración en `api/migrations/`.

</details>

<details>
<summary><b>He pedido una contraseña nueva y no me llega el correo</b></summary>

- Sin `SMTP_HOST` en el `.env` no se envía nada: el correo está en `docker compose logs web`.
- Con SMTP configurado, si el envío falla el error aparece en `docker compose logs web` y la
  contraseña no cambia (a propósito, la página muestra el mismo mensaje que si hubiera ido bien).
- El usuario necesita un email en la bbdd: el `admin` lo toma de `APP_ADMIN_EMAIL`.

</details>

<details>
<summary><b>¿Cómo asigno un rol a un usuario, o hago administrador a otro?</b></summary>

Desde http://localhost/usuarios: pulsa el usuario y, en su detalle, marca «Administrador» y
guarda, o añade y quita roles en la tabla «Roles». El rol se crea antes en http://localhost/roles.

</details>

<details>
<summary><b>He creado un usuario y no le llega la contraseña</b></summary>

- Si el correo falla, el usuario **no se crea** y la pantalla lo dice; el motivo está en
  `docker compose logs web --tail 30`. Revisa también la carpeta de spam.
- Sin `SMTP_HOST` en el `.env`, el correo (con la contraseña) se escribe en `docker compose logs web`.
- Si el usuario ya existe y perdió la contraseña, puede pedir otra en «¿Olvidaste tu contraseña?».

</details>

<details>
<summary><b>Tras actualizar me pide iniciar sesión otra vez</b></summary>

Es normal una vez: desde la issue #6 la sesión guarda el id del usuario en vez del nombre, y las
sesiones antiguas dejan de valer.

</details>

<details>
<summary><b>No veo «Usuarios», «Roles» ni «Plantillas» en el desplegable de la cuenta</b></summary>

Solo aparecen al administrador (`usuarios.es_admin = true`). Si acabas de cambiarlo en la bbdd,
recarga la página.

</details>

<details>
<summary><b>Tras actualizar, la pantalla se ve rara o falta algo (p. ej. el desplegable de las pruebas)</b></summary>

El navegador sigue con la versión anterior del frontend. Recarga sin caché: `Cmd + Shift + R`
(Mac) o `Ctrl + Shift + R` (Windows/Linux).

</details>
