"""Ayudas para los tests de punta a punta: configuración, esperas, login y la API para preparar y limpiar.

Para qué: que cada test se lea como lo que hace una persona («entrar», «esperar al botón», «pulsar»)
y no repita la mecánica de Selenium. Los tests importan de aquí; las fixtures están en conftest.py.

Configuración (variables de entorno, con valores por defecto):
  - E2E_URL: dónde está la app (por defecto http://localhost, la de docker compose).
  - E2E_USUARIO: con quién se entra (por defecto admin).
  - E2E_PASSWORD: su contraseña. Se busca en el entorno, luego en el .env de la raíz y, si no está,
    se usa APP_ADMIN_PASSWORD del .env (solo vale si no se cambió tras crear la bbdd). Así los
    secretos siguen solo en el .env.

Quién lo usa: conftest.py y los test_*.py de esta carpeta.
"""

import os
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

RAIZ = Path(__file__).resolve().parent.parent
ESPERA_S = 10  # lo que se espera a que aparezca algo antes de dar el test por fallido
PREFIJO = "e2e-"  # todo lo que crean los tests empieza así; la limpieza borra lo que lo lleve


def _leer_env(clave: str) -> str | None:
    """Valor de `clave` en el .env de la raíz (formato CLAVE=valor), o None."""
    env = RAIZ / ".env"
    if not env.exists():
        return None
    for linea in env.read_text(encoding="utf-8").splitlines():
        if linea.strip().startswith(f"{clave}="):
            return linea.split("=", 1)[1].strip().strip('"').strip("'") or None
    return None


URL = os.environ.get("E2E_URL", "http://localhost").rstrip("/")
USUARIO = os.environ.get("E2E_USUARIO", "admin")
PASSWORD = os.environ.get("E2E_PASSWORD") or _leer_env("E2E_PASSWORD") or _leer_env("APP_ADMIN_PASSWORD")


def nombre_unico(base: str) -> str:
    """Nombre que no choca con otra ejecución: «e2e-proyecto-1733051234567»."""
    return f"{PREFIJO}{base}-{time.time_ns() // 1_000_000}"


def numero(id_html: str) -> int:
    """El id de la bbdd que va al final del id de un elemento: «proyecto-12» → 12."""
    return int(id_html.rsplit("-", 1)[1])


def esperar(driver: WebDriver, id_html: str, condicion=EC.visibility_of_element_located,
            segundos: float = ESPERA_S) -> WebElement:
    """Espera (hasta `segundos`) al elemento con ese id y lo devuelve. Nunca sleep: espera lo justo."""
    return WebDriverWait(driver, segundos).until(condicion(("id", id_html)))


def esperar_que(driver: WebDriver, condicion, segundos: float = ESPERA_S):
    """Espera a cualquier condición de expected_conditions (o una función driver → valor)."""
    return WebDriverWait(driver, segundos).until(condicion)


def escribir(driver: WebDriver, id_html: str, texto: str) -> None:
    """Vacía el campo y escribe `texto`."""
    campo = esperar(driver, id_html)
    campo.clear()
    campo.send_keys(texto)


def pulsar(driver: WebDriver, id_html: str) -> None:
    """Espera a que el botón o enlace se pueda pulsar (visible y activo) y lo pulsa."""
    esperar(driver, id_html, EC.element_to_be_clickable).click()


def fila_con(driver: WebDriver, texto: str) -> WebElement:
    """Espera a la fila de una tabla que contiene `texto` (p. ej. el nombre recién creado) y la devuelve."""
    return esperar_que(driver, EC.visibility_of_element_located(("xpath", f"//tr[.//*[normalize-space()='{texto}']]")))


def desaparece(driver: WebDriver, id_html: str) -> None:
    """Espera a que el elemento ya no esté (o no se vea): p. ej. la fila de algo recién borrado."""
    esperar_que(driver, EC.invisibility_of_element_located(("id", id_html)))


def entrar(driver: WebDriver, usuario: str = USUARIO, password: str | None = PASSWORD) -> None:
    """Inicia sesión por la pantalla de login y espera a estar dentro (menú de Proyectos visible)."""
    driver.get(f"{URL}/login")
    escribir(driver, "login-usuario", usuario)
    escribir(driver, "login-password", password or "")
    pulsar(driver, "login-entrar")
    esperar(driver, "menu-proyectos")


@contextmanager
def api() -> Iterator[httpx.Client]:
    """Cliente de la API con sesión de administrador, para preparar datos y limpiar: `with api() as c:`.

    El captcha va vacío: los tests exigen ALTCHA_ENABLED=false (lo comprueba conftest.py).
    """
    with httpx.Client(base_url=URL, timeout=30) as cliente:
        r = cliente.post("/api/auth/login", json={"username": USUARIO, "password": PASSWORD, "altcha": ""})
        r.raise_for_status()
        yield cliente


def borrar_restos(c: httpx.Client) -> list[str]:
    """Borra por la API usuarios, roles y proyectos «e2e-…»; devuelve lo que no se pudo borrar.

    Primero usuarios (un rol asignado no se puede borrar) y luego roles y proyectos (sus documentos
    se van en cascada). Un borrado que falla no para la limpieza: se apunta y se sigue con lo demás.
    """
    def listar(ruta: str) -> list[dict]:
        r = c.get(ruta)
        r.raise_for_status()  # 401/503: que no se recorra un mensaje de error como si fuera la lista
        return r.json()

    restos = []
    usuarios = [u for u in listar("/api/usuarios") if u["username"].startswith(PREFIJO)]
    if usuarios:
        r = c.post("/api/usuarios/borrar", json={"ids": [u["id"] for u in usuarios]})
        if r.is_error:
            restos += [f"usuario {u['username']} ({r.status_code})" for u in usuarios]
    for tipo, ruta in (("rol", "/api/roles"), ("proyecto", "/api/proyectos")):
        for x in listar(ruta):
            if x["nombre"].startswith(PREFIJO) and (r := c.delete(f"{ruta}/{x['id']}")).is_error:
                restos.append(f"{tipo} {x['nombre']} ({r.status_code})")
    return restos
