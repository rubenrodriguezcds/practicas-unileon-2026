"""Test de punta a punta de documentos: subir una muestra a un proyecto y borrarla."""

from selenium.webdriver.support import expected_conditions as EC
from utilidades import (
    RAIZ,
    URL,
    desaparece,
    entrar,
    esperar,
    esperar_que,
    fila_con,
    numero,
    pulsar,
)

MUESTRA = RAIZ / "prueba_docling" / "muestras" / "memoria.docx"  # contenido ficticio
ESTADOS = ("Pendiente", "Indexando…", "Listo", "Error")  # depende de si el indexador y Ollama están


def test_subir_y_borrar_documento(driver, proyecto):
    entrar(driver)
    driver.get(f"{URL}/proyectos/{proyecto['id']}")

    # El input de ficheros está oculto (se usa la zona de arrastrar o el botón): se hace visible para
    # que Selenium le pueda «escribir» la ruta del fichero, que es como se suben ficheros con Selenium.
    archivos = esperar(driver, "subida-archivos", EC.presence_of_element_located)
    driver.execute_script("arguments[0].hidden = false", archivos)
    archivos.send_keys(str(MUESTRA))
    esperar_que(driver, EC.text_to_be_present_in_element(("id", "subidas"), "Subido"))

    # Aparece en la tabla con su estado del asistente (cualquiera: no se espera a la IA).
    fila = fila_con(driver, MUESTRA.name)
    did = numero(fila.get_attribute("id"))
    assert any(e in fila.text for e in ESTADOS), fila.text

    # Borrar, confirmando en su aviso (cada aviso de la ficha tiene su propio prefijo de id).
    pulsar(driver, f"documento-borrar-{did}")
    pulsar(driver, "confirmar-borrar-documento-aceptar")
    desaparece(driver, f"documento-{did}")
