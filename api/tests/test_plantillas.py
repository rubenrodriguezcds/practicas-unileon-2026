"""Tests de las plantillas de validaciones (/api/plantillas) y de copiarlas a un proyecto.

Para qué: los proyectos son del mismo tipo (p. ej. de red), así que sus validaciones se definen una
vez en una plantilla y se copian. Se fija el contrato:
  - solo el administrador (401/403 en todos los endpoints);
  - nombre de plantilla único sin distinguir mayúsculas (409);
  - sus validaciones se comprueban con el MISMO catálogo que las de los proyectos (422 con motivo);
  - copiar añade las validaciones al final de las del proyecto y no las enlaza: cambiar la plantilla
    después no cambia lo copiado, y se puede copiar al crear el proyecto.

Cómo: la app y la bbdd en memoria de tests/factories.py.
"""

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import create_app
from tests.factories import FakeDB, make_settings, solve_captcha

VLAN = {"nombre": "Aparecen las VLAN", "tipo": "patron", "config": {"patron": r"\mVLAN\s*\d+"}}
RUTAS = {"nombre": "Tabla de rutas", "tipo": "ia", "config": {"pregunta": "¿Está definida la tabla de rutas?"}}
RED = {"nombre": "Proyecto de red", "descripcion": "Lo mínimo de un proyecto de red"}

ENDPOINTS = [
    ("get", "/api/plantillas", None),
    ("post", "/api/plantillas", RED),
    ("get", "/api/plantillas/1", None),
    ("put", "/api/plantillas/1", RED),
    ("delete", "/api/plantillas/1", None),
    ("post", "/api/plantillas/1/validaciones", VLAN),
    ("put", "/api/plantillas/1/validaciones/1", VLAN),
    ("delete", "/api/plantillas/1/validaciones/1", None),
    ("post", "/api/proyectos/1/validaciones/desde-plantilla", {"plantilla_id": 1}),
]


@pytest.fixture
def fake():
    f = FakeDB()
    f.users["pepe"] = f.user("clave")
    f.add_project("Red Norte")  # id 1
    return f


def cliente(fake, monkeypatch, usuario=None, clave=None):
    app = create_app(make_settings())
    conn = fake.install(monkeypatch)
    app.dependency_overrides[db.get_conn] = lambda: conn
    c = TestClient(app)
    if usuario:
        r = c.post("/api/auth/login", json={"username": usuario, "password": clave,
                                            "altcha": solve_captcha(app.state.settings)})
        assert r.status_code == 200
    return c


@pytest.fixture
def admin(fake, monkeypatch):
    return cliente(fake, monkeypatch, "admin", "secreto")


def plantilla_red(admin):
    """Plantilla «Proyecto de red» con dos validaciones; devuelve su id."""
    pid = admin.post("/api/plantillas", json=RED).json()["id"]
    admin.post(f"/api/plantillas/{pid}/validaciones", json=VLAN)
    admin.post(f"/api/plantillas/{pid}/validaciones", json=RUTAS)
    return pid


@pytest.mark.parametrize("method, url, body", ENDPOINTS)
def test_sin_sesion_401(fake, monkeypatch, method, url, body):
    assert cliente(fake, monkeypatch).request(method, url, json=body).status_code == 401


@pytest.mark.parametrize("method, url, body", ENDPOINTS)
def test_usuario_normal_403(fake, monkeypatch, method, url, body):
    assert cliente(fake, monkeypatch, "pepe", "clave").request(method, url, json=body).status_code == 403


# --- Plantillas ---

def test_crear_listar_y_ver_una_plantilla_con_sus_validaciones_en_orden(admin):
    r = admin.post("/api/plantillas", json={"nombre": "  Proyecto de red  ", "descripcion": "  "})
    assert r.status_code == 201
    assert r.json() == {"id": 1, "nombre": "Proyecto de red", "descripcion": None, "num_validaciones": 0}
    assert admin.post("/api/plantillas/1/validaciones", json=VLAN).status_code == 201
    admin.post("/api/plantillas/1/validaciones", json=RUTAS)
    assert admin.get("/api/plantillas").json()[0]["num_validaciones"] == 2
    p = admin.get("/api/plantillas/1").json()
    assert [(v["nombre"], v["tipo"], v["orden"]) for v in p["validaciones"]] == [
        ("Aparecen las VLAN", "patron", 1), ("Tabla de rutas", "ia", 2)]
    assert p["validaciones"][0]["config"] == {"patron": r"\mVLAN\s*\d+"}


def test_listado_por_nombre(admin):
    admin.post("/api/plantillas", json={"nombre": "Web"})
    admin.post("/api/plantillas", json={"nombre": "base de datos"})
    assert [p["nombre"] for p in admin.get("/api/plantillas").json()] == ["base de datos", "Web"]


def test_nombre_repetido_409(admin):
    admin.post("/api/plantillas", json=RED)
    assert admin.post("/api/plantillas", json={"nombre": "PROYECTO DE RED"}).status_code == 409


@pytest.mark.parametrize("body", [{}, {"nombre": "  "}, {"nombre": "x" * 101}, {"nombre": "x", "descripcion": "y" * 1001}])
def test_plantilla_no_valida_422(admin, body):
    assert admin.post("/api/plantillas", json=body).status_code == 422


def test_editar_y_borrar_una_plantilla(admin):
    pid = plantilla_red(admin)
    r = admin.put(f"/api/plantillas/{pid}", json={"nombre": "Red", "descripcion": "Mínimos"})
    assert (r.json()["nombre"], r.json()["descripcion"], r.json()["num_validaciones"]) == ("Red", "Mínimos", 2)
    assert admin.delete(f"/api/plantillas/{pid}").status_code == 204
    assert admin.get(f"/api/plantillas/{pid}").status_code == 404
    assert admin.delete(f"/api/plantillas/{pid}").status_code == 404


def test_editar_con_nombre_de_otra_409_e_inexistente_404(admin):
    admin.post("/api/plantillas", json={"nombre": "Web"})
    pid = admin.post("/api/plantillas", json=RED).json()["id"]
    assert admin.put(f"/api/plantillas/{pid}", json={"nombre": "web"}).status_code == 409
    assert admin.put("/api/plantillas/99", json=RED).status_code == 404


# --- Validaciones de una plantilla ---

def test_las_validaciones_de_la_plantilla_usan_el_catalogo(admin):
    pid = admin.post("/api/plantillas", json=RED).json()["id"]
    r = admin.post(f"/api/plantillas/{pid}/validaciones", json={**VLAN, "config": {"patron": "VLAN ("}})
    assert r.status_code == 422 and r.json()["detail"].startswith("El patrón no es una expresión regular válida")
    r = admin.post(f"/api/plantillas/{pid}/validaciones", json={**VLAN, "tipo": "regex"})
    assert r.status_code == 422 and "desconocido" in r.json()["detail"]
    r = admin.post(f"/api/plantillas/{pid}/validaciones", json={**VLAN, "config": {"patron": "VLAN", "sobra": 1}})
    assert r.json()["config"] == {"patron": "VLAN"}


def test_validacion_en_plantilla_inexistente_404(admin):
    assert admin.post("/api/plantillas/99/validaciones", json=VLAN).status_code == 404


def test_editar_y_borrar_una_validacion_de_la_plantilla(admin):
    pid = plantilla_red(admin)
    vid = admin.get(f"/api/plantillas/{pid}").json()["validaciones"][0]["id"]
    r = admin.put(f"/api/plantillas/{pid}/validaciones/{vid}", json={**VLAN, "config": {"patron": "VLAN"}})
    assert r.status_code == 200 and r.json()["config"] == {"patron": "VLAN"}
    assert admin.delete(f"/api/plantillas/{pid}/validaciones/{vid}").status_code == 204
    assert [v["nombre"] for v in admin.get(f"/api/plantillas/{pid}").json()["validaciones"]] == ["Tabla de rutas"]
    assert admin.delete(f"/api/plantillas/{pid}/validaciones/{vid}").status_code == 404


def test_una_validacion_solo_se_toca_desde_su_plantilla(admin):
    pid = plantilla_red(admin)
    vid = admin.get(f"/api/plantillas/{pid}").json()["validaciones"][0]["id"]
    otra = admin.post("/api/plantillas", json={"nombre": "Otra"}).json()["id"]
    assert admin.put(f"/api/plantillas/{otra}/validaciones/{vid}", json=VLAN).status_code == 404
    assert admin.delete(f"/api/plantillas/{otra}/validaciones/{vid}").status_code == 404


# --- Copiar a un proyecto ---

def test_copiar_una_plantilla_anade_sus_validaciones_al_final_del_proyecto(admin):
    admin.post("/api/proyectos/1/validaciones", json={"nombre": "Propia", "tipo": "patron", "config": {"patron": "x"}})
    pid = plantilla_red(admin)
    r = admin.post("/api/proyectos/1/validaciones/desde-plantilla", json={"plantilla_id": pid})
    assert r.status_code == 201
    assert [(v["nombre"], v["orden"], v["resultado"]) for v in r.json()] == [
        ("Propia", 1, None), ("Aparecen las VLAN", 2, None), ("Tabla de rutas", 3, None)]
    assert r.json()[1]["config"] == {"patron": r"\mVLAN\s*\d+"}


def test_lo_copiado_no_cambia_si_luego_cambia_la_plantilla(admin):
    pid = plantilla_red(admin)
    admin.post("/api/proyectos/1/validaciones/desde-plantilla", json={"plantilla_id": pid})
    vid = admin.get(f"/api/plantillas/{pid}").json()["validaciones"][0]["id"]
    admin.put(f"/api/plantillas/{pid}/validaciones/{vid}", json={**VLAN, "nombre": "Cambiada"})
    admin.delete(f"/api/plantillas/{pid}")
    assert [v["nombre"] for v in admin.get("/api/proyectos/1/validaciones").json()] == ["Aparecen las VLAN", "Tabla de rutas"]


def test_copiar_con_proyecto_o_plantilla_inexistentes_404(admin):
    pid = plantilla_red(admin)
    assert admin.post("/api/proyectos/99/validaciones/desde-plantilla", json={"plantilla_id": pid}).status_code == 404
    assert admin.post("/api/proyectos/1/validaciones/desde-plantilla", json={"plantilla_id": 99}).status_code == 404
    assert admin.post("/api/proyectos/1/validaciones/desde-plantilla", json={}).status_code == 422


def test_al_crear_un_proyecto_se_puede_elegir_una_plantilla(admin):
    pid = plantilla_red(admin)
    r = admin.post("/api/proyectos", json={"nombre": "Red Sur", "plantilla_id": pid})
    assert r.status_code == 201
    validaciones = admin.get(f"/api/proyectos/{r.json()['id']}/validaciones").json()
    assert [v["nombre"] for v in validaciones] == ["Aparecen las VLAN", "Tabla de rutas"]


def test_crear_un_proyecto_con_una_plantilla_inexistente_422_y_no_lo_crea(admin, fake):
    r = admin.post("/api/proyectos", json={"nombre": "Red Sur", "plantilla_id": 99})
    assert r.status_code == 422 and r.json()["detail"] == "La plantilla no existe"
    assert [p["nombre"] for p in admin.get("/api/proyectos").json()] == ["Red Norte"]
