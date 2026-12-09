# Tests de punta a punta con Selenium — diseño

> **Nota (estado actual):** después se añadieron `e2e/test_ia.py` (indexado, buscador con resumen y
> validaciones; marca `ia`, se lanzan con `pytest -m ia` y se saltan si Ollama no responde) y
> `e2e/test_limpieza.py` (la limpieza, sin navegador). Las ayudas (`entrar`, `esperar`,
> `nombre_unico`, configuración) están en `e2e/utilidades.py`; `conftest.py` tiene las fixtures.

## Qué se quiere

Tests *end to end*: un navegador de verdad abre la app levantada con Docker y recorre los flujos
como lo haría una persona (entrar, crear un proyecto, subir un documento…), comprobando que web,
API y base de datos encajan. Los tests unitarios (`pytest` de la API, `vitest` del frontend)
prueban cada pieza aislada con dobles; estos prueban el conjunto.

Además, que el equipo aprenda a escribir y lanzar tests con Selenium: el formato tiene que ser
fácil de leer y de ampliar, y se tiene que poder ver el navegador mientras se ejecuta.

## Alcance

- **Dentro**: login (bien, mal, cerrar sesión), proyectos (crear, abrir, editar, borrar), documentos
  (subir una muestra y borrarla), usuarios (crear y borrar) y roles (crear, asignar a un usuario,
  quitar). Capturas de pantalla cuando un test falla. Limpieza de lo que crean los tests.
- **Fuera, de momento**: lo que depende de la IA (indexado terminado, buscador, resumen,
  validaciones con IA), porque necesita el túnel a Ollama y tarda; el reseteo de contraseña (manda
  un correo); entrar como usuario normal (su contraseña llega por correo, no se puede leer desde el
  test). Se pueden añadir después con una marca (`@pytest.mark.ia`) para lanzarlos aparte.

## Opciones consideradas

| | Cómo | A favor | En contra |
|---|---|---|---|
| **A. pytest en el PC, Chrome visible** (elegida) | Carpeta `e2e/` con tests en Python; se lanzan con `pytest` contra `http://localhost` | Se ve el navegador moverse: lo mejor para aprender. Selenium descarga solo el `chromedriver` | Hay que tener Chrome y poner `ALTCHA_ENABLED=false` mientras se prueba |
| **B. Todo en Docker** (para CI, más adelante) | Contenedor `selenium/standalone-chrome` + contenedor de tests, en un perfil del compose | No se instala nada; igual en cualquier PC; es lo que usaría un CI | Navegador sin ventana; verlo exige publicar el puerto del visor (choca con la regla de puertos) |
| **C. Selenium IDE** (para aprender) | Extensión del navegador que graba los clics y los guarda en `.side` | Lo más rápido para empezar; puede exportar a Python | Tests grabados frágiles y difíciles de mantener |

Se elige **A** porque el objetivo incluye aprender a manejarlo y ver los tests ejecutarse. **B** es
el paso natural si se monta CI: los mismos tests, solo cambia dónde corre el navegador
(`webdriver.Remote` en vez de `webdriver.Chrome`). **C** se puede usar al lado para grabar un flujo
y ver el código que genera.

## Cómo

- **Carpeta `e2e/`** en la raíz, independiente de `api/` y `frontend/`, con su `requirements.txt`
  (`selenium`, `pytest`, `httpx`) y su entorno virtual. No forma parte de `cd api && pytest -q`:
  estos tests sí necesitan la app real levantada (excepción consciente a «ningún test depende de
  servicios reales», que vale para los unitarios).
- **Configuración por variables de entorno**, con valores por defecto:
  - `E2E_URL` (por defecto `http://localhost`);
  - `E2E_USUARIO` (por defecto `admin`);
  - `E2E_PASSWORD`: si no está, se lee `APP_ADMIN_PASSWORD` del `.env` de la raíz (los secretos
    siguen solo en `.env`);
  - `E2E_HEADLESS=1` para lanzarlos sin ventana.
- **`conftest.py`** con lo común:
  - el navegador (Chrome) como fixture, uno por test, para que un fallo no arrastre al siguiente;
  - `entrar(driver)`: hace login;
  - ayudas pequeñas para esperar a un elemento por `id` (`WebDriverWait`, nunca `sleep`).
- **Elementos siempre por `id`** (los de la rama `feature/selenium-ids`).
- **Nada falla en silencio**: si la página de login muestra el captcha, los tests paran con un
  mensaje claro («pon ALTCHA_ENABLED=false en el .env y reinicia la web»). Si un test falla, se
  guarda una captura en `e2e/capturas/` con el nombre del test.
- **Datos**: todo lo que crea un test lleva el prefijo `e2e-` y un sello de tiempo. Al terminar la
  sesión se borra por la API (con `httpx`) todo lo que empiece por `e2e-`, aunque algún test haya
  fallado a mitad. Así se puede lanzar contra la bbdd de desarrollo sin ensuciarla.
- **Ficheros de prueba**: la subida usa una muestra ficticia de `prueba_docling/muestras/`.
- **Un fichero de tests por pantalla**: `test_login.py`, `test_proyectos.py`, `test_documentos.py`,
  `test_usuarios_roles.py`.
- **`e2e/README.md`**: instalar, preparar la app, lanzar (con y sin ventana), leer un fallo, escribir
  un test nuevo, y las opciones B y C para más adelante.
- `.gitignore`: `e2e/.venv/` y `e2e/capturas/`.

## Decidido

1. Opción A, sin descartar B (CI) y C (aprender/grabar).
2. Fuera de momento lo que depende de la IA, el reseteo y el usuario normal.
3. Los tests limpian lo que crean; no hace falta una bbdd aparte.
4. **`ALTCHA_ENABLED=false` tiene que valer también en la web.** Hoy solo lo respeta la API: la web
   pinta siempre el widget y «Entrar» espera a resolverlo, así que un test no podría entrar (y hacer
   que un test resuelva el captcha es justo lo que el captcha impide). Cambio previo: la API dice si
   el captcha está activo (`GET /api/captcha/estado` → `{"activo": bool}`) y Login y Reseteo no
   pintan el widget ni lo esperan cuando no lo está. En producción (captcha activo) no cambia nada.
