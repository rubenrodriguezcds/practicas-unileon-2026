# Instalación paso a paso

Guía para instalar el gestor documental en un ordenador propio partiendo de cero: desde clonar el
repositorio hasta subir el primer documento y hacerle una pregunta al buscador. El
[README](README.md) tiene el resumen y la referencia completa: variables, API, cómo funciona por
dentro y problemas frecuentes.

## Índice

1. [Qué se va a instalar](#1-qué-se-va-a-instalar)
2. [Requisitos](#2-requisitos)
3. [Descargar el código](#3-descargar-el-código)
4. [Configurar el `.env`](#4-configurar-el-env)
5. [Preparar Ollama (la IA)](#5-preparar-ollama-la-ia)
6. [Arrancar](#6-arrancar)
7. [Comprobar que todo funciona](#7-comprobar-que-todo-funciona)
8. [Primer uso](#8-primer-uso)
9. [Parar, actualizar y desinstalar](#9-parar-actualizar-y-desinstalar)
10. [Si algo falla](#10-si-algo-falla)

## 1. Qué se va a instalar

Todo corre en Docker salvo Ollama, que es el programa que ejecuta los modelos de IA:

| Pieza | Qué es | Dónde corre |
|---|---|---|
| `web` | La aplicación (API FastAPI + pantallas React) | Docker, puerto `80` |
| `db` | PostgreSQL 16 con pgvector, más un servidor SSH para administrarla | Docker, puertos `1521` y `22` |
| `docling` | Lee los documentos (texto, tablas, OCR) y los trocea | Docker, sin puertos |
| `indexador` | En segundo plano convierte, trocea y vectoriza los documentos subidos | Docker, sin puertos |
| Ollama | Modelos de IA: `bge-m3` (embeddings) y `gemma4:e2b` (resumen y validaciones) | Fuera de Docker |

Sin Ollama la aplicación funciona igual: login, usuarios, roles, proyectos, documentos, plantillas
y validaciones de patrón. Lo que no funciona es lo que usa IA: el indexado de documentos, el
buscador, su resumen y las validaciones de tipo pregunta.

## 2. Requisitos

**Software**
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows o Mac), o Docker
  Engine con el plugin Compose v2 (Linux). Se comprueba con `docker compose version`.
- [Git](https://git-scm.com/), para clonar el repositorio. También se puede descargar el ZIP desde
  GitHub.
- [Ollama](https://ollama.com/download), si se quiere usar la IA ([paso 5](#5-preparar-ollama-la-ia)).

**Hardware**
- La configuración con la que se ha probado todo junto, Ollama incluido: 8 núcleos y 15 GB de RAM,
  sin GPU.
- Docling y los modelos de IA son lo que más consume. Con poca RAM la aplicación arranca, pero un
  documento grande puede tumbar Docling; Docker lo reinicia solo.
- Disco: unos cuantos GB libres. La imagen de Docling pesa varios GB, y los modelos de Ollama otros
  tantos.
- Sin GPU, la IA es lenta, pero funciona: vectorizar cuesta del orden de 1,6 s por trozo, y la
  primera respuesta del modelo de chat tarda alrededor de un minuto mientras se carga.

**Puertos libres en el ordenador:** `80` (web), `1521` (Postgres) y `22` (SSH del contenedor
`db`). En Linux y Mac el `22` suele estar ocupado por el SSH del propio sistema: en ese caso, ver
[Si algo falla](#10-si-algo-falla).

## 3. Descargar el código

```bash
git clone https://github.com/rubenrodriguezcds/practicas-unileon-2026.git
cd practicas-unileon-2026
```

## 4. Configurar el `.env`

Toda la configuración y los secretos van en un fichero `.env`, en la raíz del repositorio. No se
sube nunca a git. Se parte de la plantilla:

```bash
cp .env.example .env          # Windows (PowerShell): Copy-Item .env.example .env
```

Abre el `.env` con cualquier editor y cambia, como mínimo, todo lo que pone `cambia-esto`:

| Variable | Qué poner |
|---|---|
| `POSTGRES_PASSWORD` | Una contraseña para la base de datos |
| `SSH_PASSWORD` | Una contraseña para el SSH del contenedor `db` |
| `APP_ADMIN_PASSWORD` | La contraseña del usuario `admin` de la aplicación. **Apúntala**: se fija al crear la base de datos y cambiarla después obliga a borrarla |
| `APP_SECRET` | Un secreto de **al menos 32 caracteres**. Si es más corto, la web no arranca |
| `ALTCHA_HMAC_KEY` | Otro secreto de **al menos 32 caracteres**, distinto del anterior |

Para generar los dos secretos (cualquiera de estos comandos):

```bash
python -c "import secrets;print(secrets.token_hex(32))"
openssl rand -hex 32
```

El resto se puede dejar como está para empezar:

- **Correo** (`SMTP_*`): vacío = **modo log**. Los correos de «contraseña nueva» no se envían, se
  escriben en `docker compose logs web` con la contraseña en claro. Para probar en local vale; para
  usarlo con más gente hay que poner un servidor SMTP (el README explica Brevo y Gmail).
- **`APP_ADMIN_EMAIL`**: el correo al que le llega al `admin` su contraseña nueva si la resetea.
- **`OLLAMA_URL`**: se ajusta en el paso siguiente.

La lista completa de variables, con sus valores por defecto, está en la tabla
«Variables de entorno» del README.

## 5. Preparar Ollama (la IA)

La aplicación habla con Ollama en la dirección que diga `OLLAMA_URL`. Desde dentro de un
contenedor, `localhost` es el propio contenedor y no el ordenador; por eso se usa
`host.docker.internal`, que es «el ordenador, visto desde Docker». Elige una de estas tres
opciones.

### Opción A: Ollama en el mismo ordenador (lo normal si instalas la app para ti)

1. Instala Ollama desde <https://ollama.com/download>.
2. Descarga los dos modelos. Tardan un rato, porque son varios GB:
   ```bash
   ollama pull bge-m3
   ollama pull gemma4:e2b
   ```
3. Comprueba que Ollama responde: `curl http://localhost:11434/api/version` tiene que devolver su
   versión. En Windows, usa `curl.exe`.
4. En el `.env`:
   ```
   OLLAMA_URL=http://host.docker.internal:11434
   ```
5. **Solo en Linux:** Ollama escucha por defecto solo en `127.0.0.1`, y los contenedores no lo
   ven. Hay que hacer que escuche también en la red de Docker (`172.17.0.1`, la IP de `docker0`):
   ```bash
   sudo systemctl edit ollama
   ```
   Añade estas líneas, guarda y reinicia Ollama:
   ```
   [Service]
   Environment="OLLAMA_HOST=172.17.0.1:11434"
   ```
   ```bash
   sudo systemctl restart ollama
   curl http://172.17.0.1:11434/api/version     # debe dar la versión
   ```
   A partir de aquí, los comandos de `ollama` en esa máquina necesitan
   `OLLAMA_HOST=172.17.0.1:11434` delante, por ejemplo `OLLAMA_HOST=172.17.0.1:11434 ollama list`.
   En Windows y Mac (Docker Desktop) este paso no hace falta.

### Opción B: Ollama en otra máquina, por un túnel SSH

Es la forma en la que trabaja el equipo: Ollama está en un servidor y cada ordenador abre un túnel
hasta él.

1. En el servidor, Ollama con los dos modelos descargados (como en la opción A, Linux incluido).
2. En tu ordenador, abre el túnel en una terminal aparte y **déjala abierta** mientras uses la app:
   ```bash
   ssh -N -o ServerAliveInterval=15 -L 11435:172.17.0.1:11434 <usuario>@<servidor>
   ```
   El túnel lleva el puerto `11435` de tu ordenador al Ollama del servidor.
3. En el `.env`, el valor que trae la plantilla:
   ```
   OLLAMA_URL=http://host.docker.internal:11435
   ```

### Opción C: sin IA

No hace falta nada. La app funciona y los documentos se suben, pero en la columna «Asistente» se
quedan en «Error: Ollama no responde…» y el buscador responde 503. Si más adelante se arranca
Ollama, los documentos se reintentan solos; los que ya agotaron sus 3 intentos se pueden volver a
poner en cola como explica el README del indexador.

## 6. Arrancar

```bash
docker compose up -d --build
```

- La **primera vez tarda**: se construyen las imágenes y se descarga la de Docling, que pesa varios
  GB. Las siguientes veces arranca en segundos.
- Al arrancar por primera vez, la base de datos crea sus tablas y el usuario `admin`, con la
  contraseña de `APP_ADMIN_PASSWORD`. La API aplica después las migraciones.

Mira cómo va:

```bash
docker compose ps
```

Todo está listo cuando `db` y `docling` salen `healthy` y `web` e `indexador` salen `Up`. Docling
puede tardar alrededor de un minuto en ponerse `healthy`.

## 7. Comprobar que todo funciona

| Comprobación | Cómo | Qué debe salir |
|---|---|---|
| La API responde | <http://localhost/api/health> | `{"status":"ok"}` |
| La web carga | <http://localhost/login> | La pantalla de login con el captcha |
| El `admin` entra | Usuario `admin` y la contraseña de `APP_ADMIN_PASSWORD` | La pantalla de Proyectos |
| La app llega a Ollama | `docker compose exec web python -c "import os,urllib.request;print(urllib.request.urlopen(os.environ['OLLAMA_URL']+'/api/version').read())"` | La versión de Ollama |
| Logs sin errores | `docker compose logs --tail 50 web indexador` | Sin trazas de error |

> [!NOTE]
> El captcha necesita un **contexto seguro** del navegador: HTTPS o `localhost`. En
> `http://localhost` funciona. Si se abre la app desde otra máquina por `http://<ip>`, falla la
> verificación; en ese caso, se entra con un túnel SSH (`ssh -N -L 8080:localhost:80
> <usuario>@<servidor>` y luego `http://localhost:8080`) o se pone HTTPS delante.

## 8. Primer uso

1. **Entra** en <http://localhost/login> como `admin`.
2. **Crea un proyecto** en Proyectos: nombre, tipo y descripción.
3. **Sube documentos** arrastrándolos a la ficha del proyecto: PDF, Word, Excel, PowerPoint,
   Visio, imágenes o texto, de hasta 50 MB por defecto. La columna «Asistente» pasa de
   «Pendiente» a «Indexando…» y después a «Listo (N trozos)». Sin GPU, un documento normal tarda
   de unos segundos a unos minutos.
4. **Pregunta en el Buscador** (menú superior) algo que esté en los documentos. Salen los trozos más
   parecidos y, encima, un resumen de la IA con citas `[1]`, `[2]`… La primera pregunta tarda más,
   porque el modelo se está cargando.
5. **Validaciones:** en la ficha del proyecto, la sección «Validación» permite añadir
   comprobaciones (un patrón de texto, un mínimo de apariciones o una pregunta a la IA) y lanzarlas
   con «Validar todo». Las **plantillas** (desplegable de la cuenta → Plantillas) guardan listas de
   validaciones para copiarlas a otros proyectos.
6. **Usuarios:** en el desplegable de la cuenta → Usuarios, el `admin` da de alta a más gente. La
   contraseña de cada usuario nuevo le llega por correo; en modo log, sale en
   `docker compose logs web`. Un usuario normal ve, busca y valida, pero no crea, edita ni borra.

## 9. Parar, actualizar y desinstalar

| Qué | Comando |
|---|---|
| Parar (los datos se conservan) | `docker compose down` |
| Volver a arrancar | `docker compose up -d` |
| Actualizar a la última versión | `git pull` y después `docker compose up -d --build`. Las migraciones se aplican solas. Si `.env.example` trae variables nuevas, añádelas a tu `.env` |
| Copia de seguridad de la base de datos | `docker compose exec db pg_dump -U gestor gestor > copia.sql` |
| **Borrar todos los datos** | `docker compose down -v`: borra la base de datos con proyectos, documentos y usuarios. Al volver a arrancar se crea vacía, con el `admin` del `.env` |
| Desinstalar del todo | `docker compose down -v --rmi local` y borrar la carpeta del repositorio |

## 10. Si algo falla

Los casos más comunes, en detalle, en la sección «Problemas frecuentes» del README. Resumen:

| Síntoma | Causa probable | Solución |
|---|---|---|
| `web` no arranca o se para nada más arrancar | `APP_SECRET` o `ALTCHA_HMAC_KEY` de menos de 32 caracteres | `docker compose logs web`, corregir el `.env` y `docker compose up -d` |
| El `admin` no entra con la contraseña del `.env` | La base de datos se creó antes con otra contraseña | `docker compose down -v` y `up -d` (borra los datos) |
| «Puerto ya en uso» al arrancar | El `80` o el `22` los usa otro programa (en Linux y Mac, el `22` suele ser el SSH del sistema) | Cambiar el puerto del host en un `docker-compose.override.yml`, por ejemplo `"2222:22"` para `db` (la clave `ports: !override` exige Compose 2.24 o posterior) |
| Documentos en «Error: Ollama no responde…» o el buscador da 503 | La app no llega a Ollama | Revisar el [paso 5](#5-preparar-ollama-la-ia): Ollama arrancado, modelos descargados, `OLLAMA_URL` correcta y, en la opción B, el túnel abierto |
| El captcha dice que falla la verificación | La app se abre por `http://<ip>`, que no es un contexto seguro | Entrar por `localhost` (con un túnel si es otra máquina) o poner HTTPS |
| No llega el correo de contraseña nueva | `SMTP_HOST` vacío (modo log) o SMTP mal configurado | Buscarla en `docker compose logs web` o revisar las variables `SMTP_*` |
| La pantalla se ve rara tras actualizar | El navegador guarda la versión anterior | Recargar sin caché: `Ctrl + Shift + R` (`Cmd + Shift + R` en Mac) |
