"""Test de la limpieza final (borrar_restos) con la API simulada: no abre navegador.

Para qué: que un borrado que falla (p. ej. 409, un rol aún asignado) no se pierda en silencio, sino
que salga en la lista de restos y la limpieza siga con lo demás.
"""

import httpx
from utilidades import borrar_restos


def api_falsa(fallan: set[str], hechas: list[str]) -> httpx.Client:
    datos = {
        "/api/usuarios": [{"id": 1, "username": "e2e-usuario-1"}, {"id": 2, "username": "pepe"}],
        "/api/roles": [{"id": 5, "nombre": "e2e-rol-1"}, {"id": 6, "nombre": "e2e-rol-2"}],
        "/api/proyectos": [{"id": 9, "nombre": "e2e-proyecto-1"}, {"id": 10, "nombre": "Real"}],
    }

    def responder(req: httpx.Request) -> httpx.Response:
        clave = f"{req.method} {req.url.path}"
        if req.method == "GET":
            return httpx.Response(200, json=datos[req.url.path])
        hechas.append(clave)
        return httpx.Response(409 if clave in fallan else 204)

    return httpx.Client(base_url="http://app", transport=httpx.MockTransport(responder))


def test_borra_solo_lo_e2e_y_devuelve_vacio_si_todo_va_bien():
    hechas = []
    assert borrar_restos(api_falsa(set(), hechas)) == []
    assert hechas == ["POST /api/usuarios/borrar", "DELETE /api/roles/5", "DELETE /api/roles/6",
                      "DELETE /api/proyectos/9"]


def test_un_borrado_que_falla_sale_en_los_restos_y_sigue_con_lo_demas():
    hechas = []
    restos = borrar_restos(api_falsa({"DELETE /api/roles/5"}, hechas))
    assert restos == ["rol e2e-rol-1 (409)"]
    assert "DELETE /api/proyectos/9" in hechas  # no se para en el primer fallo
