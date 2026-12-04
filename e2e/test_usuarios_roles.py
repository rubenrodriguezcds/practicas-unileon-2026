"""Tests de punta a punta de usuarios y roles: crear, asignar un rol, quitarlo y borrar.

Usuarios y Roles confirman el borrado con el aviso nativo del navegador (window.confirm): Selenium lo
acepta con `driver.switch_to.alert`; si no, el test se quedaría bloqueado.
"""

from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import Select
from utilidades import (
    URL,
    desaparece,
    entrar,
    escribir,
    esperar,
    esperar_que,
    fila_con,
    nombre_unico,
    numero,
    pulsar,
)


def crear_rol(driver, nombre: str) -> int:
    driver.get(f"{URL}/roles")
    escribir(driver, "roles-nombre", nombre)
    pulsar(driver, "roles-crear")
    return numero(fila_con(driver, nombre).get_attribute("id"))


def crear_usuario(driver, nombre: str) -> int:
    driver.get(f"{URL}/usuarios")
    escribir(driver, "nuevo-usuario", nombre)
    escribir(driver, "nuevo-email", "e2e@example.com")  # dominio reservado: ningún correo llega a nadie
    pulsar(driver, "usuarios-crear")
    return numero(fila_con(driver, nombre).get_attribute("id"))


def aceptar_aviso(driver) -> None:
    esperar_que(driver, EC.alert_is_present()).accept()


def test_crear_rol_asignarlo_y_quitarlo(driver):
    rol, usuario = nombre_unico("rol"), nombre_unico("usuario")
    entrar(driver)
    crear_rol(driver, rol)
    uid = crear_usuario(driver, usuario)

    pulsar(driver, f"usuario-abrir-{uid}")
    Select(esperar(driver, "rol-nuevo")).select_by_visible_text(rol)
    pulsar(driver, "usuario-anadir-rol")
    rid = numero(fila_con(driver, rol).get_attribute("id"))  # fila «usuario-rol-<id del rol>»

    pulsar(driver, f"usuario-quitar-rol-{rid}")
    desaparece(driver, f"usuario-rol-{rid}")


def test_borrar_usuario_y_rol(driver):
    rol, usuario = nombre_unico("rol"), nombre_unico("usuario")
    entrar(driver)
    rid = crear_rol(driver, rol)
    uid = crear_usuario(driver, usuario)

    pulsar(driver, f"usuario-abrir-{uid}")
    pulsar(driver, "usuario-borrar")
    aceptar_aviso(driver)
    esperar_que(driver, EC.url_to_be(f"{URL}/usuarios"))
    desaparece(driver, f"usuario-{uid}")

    driver.get(f"{URL}/roles")
    pulsar(driver, f"rol-borrar-{rid}")
    aceptar_aviso(driver)
    desaparece(driver, f"rol-{rid}")
