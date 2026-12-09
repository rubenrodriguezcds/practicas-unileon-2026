# Tests de punta a punta (Selenium)

Un navegador de verdad abre la app levantada con Docker y recorre los flujos como lo haría una
persona: entrar, crear un proyecto, subir un documento, crear usuarios y roles… Comprueban que web,
API y base de datos encajan. Los tests unitarios (`cd api && pytest -q`, `cd frontend && npm test`)
prueban cada pieza aislada; estos prueban el conjunto, y por eso **necesitan la app levantada**.
Hoy son 13 tests: 4 de IA (`-m ia`, necesitan Ollama) y 9 sin IA (2 de ellos, la limpieza, sin navegador).

## Qué hay

| Fichero | Para qué |
|---|---|
| `conftest.py` | Fixtures: comprobación inicial y limpieza final (`app`), el navegador (`driver`) y un proyecto ya creado (`proyecto`) |
| `utilidades.py` | Ayudas: `entrar`, `esperar`, `escribir`, `pulsar`, `fila_con`, `desaparece`, `nombre_unico`, la limpieza (`borrar_restos`) y la configuración |
| `test_limpieza.py` | La limpieza con la API simulada (no abre navegador) |
| `test_ia.py` | Marcados `ia`: indexado, buscador con resumen y citas, resultados plegados sin respuesta, validaciones de patrón y de IA |
| `test_login.py` | Entrar, contraseña mala, cerrar sesión |
| `test_proyectos.py` | Crear, abrir, editar y borrar un proyecto |
| `test_documentos.py` | Subir una muestra a un proyecto y borrarla |
| `test_usuarios_roles.py` | Crear un rol y un usuario, asignar y quitar el rol, borrar ambos |

## Preparar (una vez)

Hace falta Chrome instalado. Selenium descarga solo el `chromedriver` que toca.

```bash
cd e2e
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # en Linux/macOS: .venv/bin/pip
```

La app, con el captcha desactivado (un test no puede resolverlo):

1. En el `.env` de la raíz: `ALTCHA_ENABLED=false`. Con eso la web tampoco pinta el captcha.
2. Si la contraseña del `admin` ya no es la de `APP_ADMIN_PASSWORD` (esa solo se usa al crear la bbdd),
   añade `E2E_PASSWORD=<la actual>` al `.env`.
3. `docker compose up -d --build`

Si algo de esto falta, los tests paran al empezar y dicen qué arreglar.

## Lanzar

```bash
cd e2e
.venv/Scripts/python -m pytest              # con el navegador a la vista
.venv/Scripts/python -m pytest -k login     # solo los que tengan «login» en el nombre
E2E_HEADLESS=1 .venv/Scripts/python -m pytest   # sin ventana (más rápido)
```

Los de IA (`test_ia.py`) necesitan el túnel a Ollama abierto y tardan unos 2 minutos; si Ollama no
responde, se saltan con un aviso:

```bash
.venv/Scripts/python -m pytest -m "not ia"   # todo menos la IA (rápido, sin túnel)
.venv/Scripts/python -m pytest -m ia         # solo la IA
```

En PowerShell, la variable va antes: `$env:E2E_HEADLESS="1"; .venv/Scripts/python -m pytest`.

| Variable | Por defecto | Para qué |
|---|---|---|
| `E2E_URL` | `http://localhost` | Dónde está la app |
| `E2E_USUARIO` | `admin` | Con quién se entra |
| `E2E_PASSWORD` | `APP_ADMIN_PASSWORD` del `.env` | Su contraseña (se busca en el entorno y en el `.env`) |
| `E2E_HEADLESS` | (vacío) | `1` = sin ventana |

**Datos**: todo lo que crean los tests empieza por `e2e-` y se borra al terminar la ejecución, aunque
algún test falle a mitad. Se puede lanzar contra la bbdd de desarrollo. **Solo contra una instancia
local o de pruebas**: la limpieza borra todo lo que empiece por `e2e-` y los tests exigen el captcha
desactivado; nunca contra una instancia compartida o de producción.

**Si un test falla**: pytest dice en qué línea y por qué (casi siempre un `TimeoutException`: algo
que se esperaba no apareció en 10 s), y en `e2e/capturas/<nombre del test>.png` está la pantalla en
el momento del fallo.

## Escribir un test nuevo

```python
from utilidades import entrar, escribir, pulsar, fila_con, nombre_unico


def test_algo(driver):                       # `driver` = un Chrome nuevo para este test
    entrar(driver)                           # login con el usuario de la configuración
    nombre = nombre_unico("proyecto")        # «e2e-proyecto-…»: así se limpia al final
    escribir(driver, "proyectos-nombre", nombre)
    pulsar(driver, "proyectos-crear")
    assert fila_con(driver, nombre)          # espera a que la fila aparezca
```

Reglas:

- **Elementos siempre por `id`.** Los `id` siguen la convención `pantalla-elemento`
  (`login-entrar`, `proyectos-crear`) y, en las filas, llevan el id de la bbdd
  (`proyecto-borrar-12`). Si un elemento no tiene `id`, se le pone en el `.tsx`.
- **Nunca `time.sleep`.** `esperar`, `pulsar`, `fila_con` y `desaparece` esperan lo justo (máximo
  10 s). La web es React: tras un clic, la pantalla cambia cuando responde la API.
- **Lo que se cree, con `nombre_unico`**, para que la limpieza lo encuentre.
- **Avisos nativos** (`window.confirm`, en Usuarios y Roles): `esperar_que(driver, EC.alert_is_present()).accept()`.
- **Subir ficheros**: se hace visible el `input` oculto y se le manda la ruta (ver `test_documentos.py`).

## Fuera, de momento

El reseteo de contraseña (manda un correo) y entrar como usuario normal (su contraseña llega por correo).

## Si un test falla «sin motivo» en Windows

Si la sesión se pierde de vez en cuando (la app vuelve al login a mitad de un test), comprueba el reloj
de Docker: en WSL2 puede ir atrasado y saltar hacia atrás, y entonces la cookie de sesión parece «del
futuro» y la API la rechaza. Se arregla reiniciando WSL (`wsl --shutdown` y volver a abrir Docker
Desktop). Afecta a la app entera en ese PC, no solo a los tests.

## Más adelante

- **Selenium IDE** (extensión de Chrome y Firefox): graba los clics que haces y los guarda; puede
  exportarlos a Python con pytest. Útil para aprender o como borrador; los tests grabados son frágiles,
  así que conviene reescribirlos con estas ayudas.
- **En Docker / CI**: un contenedor `selenium/standalone-chrome` y otro con estos tests, en un perfil
  del compose. Solo cambia cómo se crea el navegador: `webdriver.Remote(command_executor="http://selenium:4444",
  options=...)` en vez de `webdriver.Chrome(...)`, con `E2E_URL=http://web` y siempre sin ventana.
  Es lo que usaría un CI. Ver `docs/superpowers/specs/2026-12-01-tests-e2e-selenium-design.md`.
