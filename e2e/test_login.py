"""Tests de punta a punta de la pantalla de login: entrar, contraseña mala y cerrar sesión.

Cada test abre un Chrome nuevo (fixture `driver`) y lo maneja como una persona: escribe en los campos
y pulsa los botones, siempre buscándolos por su id.
"""

from selenium.webdriver.support import expected_conditions as EC
from utilidades import URL, USUARIO, entrar, escribir, esperar, esperar_que, pulsar


def test_entrar_lleva_a_proyectos(driver):
    entrar(driver)
    esperar_que(driver, EC.url_contains("/proyectos"))
    assert USUARIO in esperar(driver, "cuenta").text  # el botón de la cuenta lleva el nombre


def test_contrasena_mala_muestra_error(driver):
    driver.get(f"{URL}/login")
    escribir(driver, "login-usuario", USUARIO)
    escribir(driver, "login-password", "no-es-esta")
    pulsar(driver, "login-entrar")
    assert esperar(driver, "login-error").text == "Usuario o contraseña incorrectos"
    assert driver.current_url.endswith("/login")


def test_cerrar_sesion(driver):
    entrar(driver)
    pulsar(driver, "cuenta")       # abre el desplegable de la cuenta
    pulsar(driver, "cuenta-salir")
    esperar(driver, "login-usuario")
    # Sin sesión, una pantalla interna manda al login.
    driver.get(f"{URL}/proyectos")
    esperar_que(driver, EC.url_contains("/login"))
