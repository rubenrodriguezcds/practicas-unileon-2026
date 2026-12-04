"""Test de punta a punta de proyectos: crear, abrir, editar y borrar, todo desde la interfaz."""

from selenium.webdriver.support import expected_conditions as EC
from utilidades import (
    desaparece,
    entrar,
    escribir,
    esperar_que,
    fila_con,
    nombre_unico,
    numero,
    pulsar,
)


def test_crear_editar_y_borrar_proyecto(driver):
    nombre = nombre_unico("proyecto")
    nuevo_nombre = nombre_unico("renombrado")
    entrar(driver)

    # Crear: aparece en la tabla. Su id de la bbdd sale del id de la fila («proyecto-12»).
    escribir(driver, "proyectos-nombre", nombre)
    escribir(driver, "proyectos-tipo", "Pruebas")
    pulsar(driver, "proyectos-crear")
    pid = numero(fila_con(driver, nombre).get_attribute("id"))

    # Abrir y editar: el título de la ficha cambia.
    pulsar(driver, f"proyecto-abrir-{pid}")
    pulsar(driver, "proyecto-editar")
    escribir(driver, "proyecto-nombre", nuevo_nombre)
    pulsar(driver, "proyecto-guardar")
    esperar_que(driver, EC.text_to_be_present_in_element(("tag name", "h1"), nuevo_nombre))

    # Volver y borrar, confirmando en el aviso: la fila desaparece.
    pulsar(driver, "proyecto-volver")
    pulsar(driver, f"proyecto-borrar-{pid}")
    pulsar(driver, "confirmar-aceptar")
    desaparece(driver, f"proyecto-{pid}")
