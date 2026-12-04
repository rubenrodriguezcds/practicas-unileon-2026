"""Fixtures de pytest para los tests de punta a punta con Selenium.

Para qué:
  - `app` (una vez por ejecución): comprueba antes de empezar que la app responde, que el captcha
    está desactivado y que hay contraseña, y para con un mensaje claro si no (en vez de veinte
    errores de Selenium). Al terminar borra por la API todo lo que empiece por «e2e-», aunque algún
    test haya fallado a mitad.
  - `driver`: un Chrome nuevo por test (un fallo no arrastra al siguiente). Con E2E_HEADLESS=1 va sin
    ventana. Si el test falla, guarda una captura en e2e/capturas/<test>.png.
  - `proyecto`: un proyecto ya creado por la API, para los tests que no prueban la creación.

Quién lo usa: pytest, al lanzar los test_*.py de esta carpeta.
"""

import os
from pathlib import Path

import httpx
import pytest
from selenium import webdriver
from utilidades import PASSWORD, PREFIJO, URL, USUARIO, api, borrar_restos, nombre_unico

CAPTURAS = Path(__file__).parent / "capturas"


@pytest.fixture(scope="session", autouse=True)
def app():
    """Comprueba que se puede probar y, al final, limpia lo que hayan creado los tests."""
    try:
        httpx.get(f"{URL}/api/health", timeout=5).raise_for_status()
    except httpx.HTTPError as e:
        pytest.exit(f"La app no responde en {URL} ({type(e).__name__}). ¿Está levantada? "
                    "docker compose up -d", returncode=1)
    estado = httpx.get(f"{URL}/api/captcha/estado", timeout=5)
    if estado.status_code == 404:
        pytest.exit("La web no está actualizada (falta /api/captcha/estado): docker compose up -d --build web",
                    returncode=1)
    try:
        activo = estado.raise_for_status().json().get("activo", True)
    except (httpx.HTTPError, ValueError):  # p. ej. la web reiniciándose: responde HTML o un 502
        pytest.exit(f"La web no responde bien en {URL}/api/captcha/estado ({estado.status_code}). "
                    "Espera a que arranque y repite", returncode=1)
    if activo:
        pytest.exit("El captcha está activo y Selenium no puede (ni debe) resolverlo. Pon "
                    "ALTCHA_ENABLED=false en el .env y reinicia la web: docker compose up -d web",
                    returncode=1)
    if not PASSWORD:
        pytest.exit("Falta la contraseña: define E2E_PASSWORD o APP_ADMIN_PASSWORD en el .env", returncode=1)
    try:
        with api():
            pass
    except httpx.HTTPStatusError:
        pytest.exit(f"No se puede entrar como «{USUARIO}» con esa contraseña. APP_ADMIN_PASSWORD solo se usa "
                    "al crear la bbdd: si se cambió después, pon E2E_PASSWORD=<la actual> en el .env",
                    returncode=1)
    yield
    _limpiar()


def _limpiar() -> None:
    """Borra lo «e2e-…» y avisa de lo que quede: nada falla en silencio."""
    try:
        with api() as c:
            restos = borrar_restos(c)
    except httpx.HTTPError as e:
        print(f"\nAVISO: no se pudo limpiar lo creado por los tests ({e}). Bórralo a mano: empieza por {PREFIJO}")
        return
    if restos:
        print(f"\nAVISO: no se pudo borrar: {', '.join(restos)}. Bórralo a mano.")


@pytest.hookimpl(wrapper=True)
def pytest_runtest_makereport(item, call):
    """Apunta en el test si ha fallado, para que la fixture `driver` sepa si hacer captura."""
    informe = yield
    if informe.when == "call":
        item.fallo = informe.failed
    return informe


@pytest.fixture
def driver(request):
    """Chrome manejado por Selenium (Selenium Manager descarga solo el chromedriver que toca)."""
    opciones = webdriver.ChromeOptions()
    if os.environ.get("E2E_HEADLESS") == "1":
        opciones.add_argument("--headless=new")
    opciones.add_argument("--window-size=1280,900")
    navegador = webdriver.Chrome(options=opciones)
    yield navegador
    if getattr(request.node, "fallo", False):
        CAPTURAS.mkdir(exist_ok=True)
        navegador.save_screenshot(str(CAPTURAS / f"{request.node.name}.png"))
    navegador.quit()


@pytest.fixture
def proyecto():
    """Un proyecto «e2e-…» creado por la API: {"id", "nombre"}. La limpieza final lo borra."""
    with api() as c:
        r = c.post("/api/proyectos", json={"nombre": nombre_unico("proyecto"), "tipo": None, "descripcion": None})
        r.raise_for_status()
        return {"id": r.json()["id"], "nombre": r.json()["nombre"]}
