"""Tests de punta a punta de la parte de IA: indexado, buscador con resumen y validaciones.

Necesitan Ollama (en desarrollo, el túnel SSH abierto) y tardan: sin GPU, una respuesta de la IA
lleva de unos segundos a más de un minuto. Van marcados con `ia`:
  - solo estos:     pytest -m ia
  - todos menos estos: pytest -m "not ia"
Si Ollama no responde, se saltan con un aviso en vez de fallar.

Preparación común (una vez para todo el fichero): un proyecto «e2e-…» con una muestra ficticia
(memoria.docx: «La migración… costará 48.500 €…», con secciones Resumen, Planificación y Riesgos)
subida por la API y esperando a que el indexador la deje «hecho».
"""

import time

import pytest
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select
from utilidades import (
    RAIZ,
    URL,
    api,
    entrar,
    escribir,
    esperar,
    esperar_que,
    fila_con,
    nombre_unico,
    numero,
    pulsar,
)

pytestmark = pytest.mark.ia

MUESTRA = RAIZ / "prueba_docling" / "muestras" / "memoria.docx"
INDEXADO_MAX_S = 300  # Docling + bge-m3 sin GPU; la primera vez también carga los modelos
IA_MAX_S = 240  # una respuesta de Gemma en frío (cargar el modelo) puede pasar del minuto


@pytest.fixture(scope="module")
def proyecto_indexado():
    """Proyecto con memoria.docx ya indexado: {"id", "nombre"}. La limpieza final lo borra."""
    with api() as c:
        if c.get("/api/busqueda", params={"q": "prueba"}).status_code in (502, 503):
            pytest.skip("Ollama no responde (¿túnel SSH cerrado?): se saltan los tests de IA")
        p = c.post("/api/proyectos", json={"nombre": nombre_unico("proyecto-ia"), "tipo": None, "descripcion": None})
        p.raise_for_status()
        pid = p.json()["id"]
        c.post(f"/api/proyectos/{pid}/documentos", files={"archivo": (MUESTRA.name, MUESTRA.read_bytes())}).raise_for_status()
        limite = time.monotonic() + INDEXADO_MAX_S
        while True:
            indexado = c.get(f"/api/proyectos/{pid}").json()["documentos"][0]["indexado"]
            if indexado["estado"] == "hecho":
                break
            if indexado["estado"] == "error" or time.monotonic() > limite:
                pytest.fail(f"El indexado no terminó: {indexado}")
            time.sleep(3)  # sondeo de la API, no del navegador
    return {"id": pid, "nombre": p.json()["nombre"]}


def test_la_ficha_muestra_el_documento_indexado(driver, proyecto_indexado):
    entrar(driver)
    driver.get(f"{URL}/proyectos/{proyecto_indexado['id']}")
    assert "Listo (" in fila_con(driver, MUESTRA.name).text  # «Listo (3 trozos)»


def buscar(driver, proyecto: str, pregunta: str) -> None:
    driver.get(f"{URL}/buscador")
    esperar_que(driver, lambda d: proyecto in [o.text for o in Select(d.find_element("id", "proyecto")).options])
    Select(esperar(driver, "proyecto")).select_by_visible_text(proyecto)
    escribir(driver, "pregunta", pregunta)
    pulsar(driver, "buscador-buscar")
    esperar(driver, "resultados", EC.presence_of_element_located)


def test_buscador_resume_citando_y_la_cita_lleva_al_resultado(driver, proyecto_indexado):
    entrar(driver)
    buscar(driver, proyecto_indexado["nombre"], "¿cuánto cuesta la migración?")
    assert MUESTRA.name in esperar(driver, "resultados").text
    # El resumen llega después (lo escribe Gemma) y tiene que citar.
    esperar_que(driver, EC.text_to_be_present_in_element(("id", "resumen-ia"), "48.500"), IA_MAX_S)
    pulsar(driver, "cita-1")
    esperar_que(driver, lambda d: "resaltado" in d.find_element("id", "resultado-1").get_attribute("class"))


def test_buscador_sin_respuesta_pliega_los_resultados(driver, proyecto_indexado):
    entrar(driver)
    buscar(driver, proyecto_indexado["nombre"], "¿quién ganó el mundial de fútbol de 2022?")
    esperar_que(driver, EC.text_to_be_present_in_element(("id", "resumen-ia"), "No lo encuentro"), IA_MAX_S)
    plegado = esperar(driver, "poco-relevantes", EC.presence_of_element_located)
    assert plegado.get_attribute("open") is None  # cerrado: hay que abrirlo para ver los resultados


def crear_validacion(driver, nombre: str, tipo: str, campos: dict[str, str]) -> int:
    """Rellena el formulario: cada tipo tiene sus campos (id «validacion-<campo>», del catálogo de la API)."""
    escribir(driver, "validacion-nombre", nombre)
    Select(esperar(driver, "validacion-tipo")).select_by_value(tipo)
    for campo, valor in campos.items():
        escribir(driver, f"validacion-{campo}", valor)
    pulsar(driver, "validacion-guardar")
    return numero(fila_con(driver, nombre).get_attribute("id"))


def estado_de(driver, vid: int, segundos: float) -> str:
    """Espera a que la validación tenga resultado y devuelve su estado («Cumple», «No cumple», «Error»)."""
    def leer(d):
        texto = d.find_element("css selector", f"#validacion-{vid} td.estado [role=img]").get_attribute("aria-label")
        return texto if texto != "Sin validar" else False
    return esperar_que(driver, leer, segundos)


def test_validaciones_de_patron_y_de_ia(driver, proyecto_indexado):
    entrar(driver)
    driver.get(f"{URL}/proyectos/{proyecto_indexado['id']}")
    patron = crear_validacion(driver, "Aparece el plan por fases", "patron", {"patron": r"tres\s+fases"})
    falta = crear_validacion(driver, "Aparece una VLAN", "patron", {"patron": r"\mVLAN\s*\d+"})
    ia = crear_validacion(driver, "Se indica el coste", "ia", {"pregunta": "¿Se indica cuánto cuesta la migración?"})

    pulsar(driver, f"validacion-validar-{patron}")
    assert estado_de(driver, patron, 30) == "Cumple"
    pulsar(driver, f"validacion-validar-{falta}")
    assert estado_de(driver, falta, 30) == "No cumple"
    pulsar(driver, f"validacion-validar-{ia}")
    assert estado_de(driver, ia, IA_MAX_S) == "Cumple"
