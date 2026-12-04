"""Validaciones de contenido por proyecto: crear, editar, borrar, listar, ejecutar y catálogo de tipos.

Para qué: el director de proyectos define qué tiene que aparecer en la documentación de un proyecto
(«las VLAN», «la tabla de rutas»…) para darlo por completo, y ve cuáles se cumplen. Diseño en
docs/superpowers/specs/2026-11-27-validaciones-design.md.

Contrato (la sección «Validación» de la ficha depende de él):
  GET    /api/tipos-validacion              → 200 [{"codigo","nombre","descripcion","campos": [campo]}]
  GET    /api/proyectos/{id}/validaciones   → 200 [validación] en orden · 404 proyecto
  POST   /api/proyectos/{id}/validaciones   {"nombre","tipo","config"} → 201 validación · 404 · 422
  PUT    /api/validaciones/{id}             {"nombre","tipo","config"} → 200 validación (sin resultado) · 404 · 422
  DELETE /api/validaciones/{id}             → 204 · 404
  POST   /api/validaciones/{id}/ejecutar    → 200 validación con su resultado nuevo · 404
                                              (los fallos de Ollama van en el resultado, como «error»)
  validación = {"id","proyecto_id","nombre","tipo","config","orden","resultado"}
  campo      = {"nombre","etiqueta","tipo": "texto"|"entero","ayuda","ejemplo","max_longitud","minimo"}
  resultado  = null (sin validar) o {"estado": "ok"|"falla"|"error","explicacion","resumen","ejecutada",
               "pruebas": [{"documento_id","documento","paginas","texto"}]}
  En todos: 401 sin sesión · 503 bbdd caída. POST, PUT y DELETE de validaciones: 403 si no es administrador.

Decisiones:
  - Los tipos NO están fijos aquí: los define el catálogo (app/validadores/). `tipo` es su código y
    `config` el JSON con sus campos; se comprueba con el catálogo al crear y al editar (422 con el
    motivo: tipo desconocido, falta un campo, un patrón que Postgres no acepta…). Lo que no es un
    campo del tipo se descarta.
  - Editar una validación borra su resultado: ya no corresponde a lo que se comprueba.
  - Ejecutar le pide al catálogo la pieza del tipo. Una validación de un tipo que ya no existe
    (p. ej. retirado del catálogo) queda en «error», no rompe la página.
  - Ver, ejecutar y el catálogo: cualquier usuario con sesión. Crear, editar y borrar: solo el
    administrador (reunión del 04-12). Ejecutar no cambia la validación, solo comprueba.

Quién lo usa: main.py lo registra; usa db.py, deps.py y app/validadores/.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, StringConstraints

from app import db, validadores
from app.db import get_conn
from app.deps import require_admin, require_user

# Tres routers (bajo /api/proyectos, /api/validaciones y /api/tipos-validacion) para cualquier usuario con
# sesión: ver y ejecutar. Crear, editar y borrar piden además administrador (SOLO_ADMIN en cada endpoint).
proyectos_router = APIRouter(prefix="/api/proyectos", dependencies=[Depends(require_user)])
router = APIRouter(prefix="/api/validaciones", dependencies=[Depends(require_user)])
tipos_router = APIRouter(prefix="/api/tipos-validacion", dependencies=[Depends(require_user)])
SOLO_ADMIN = [Depends(require_admin)]

PROYECTO_NO_EXISTE = "El proyecto no existe"
NO_EXISTE = "La validación no existe"


class ValidacionIn(BaseModel):
    """Cuerpo de POST y PUT. `config` lo comprueba el catálogo según el `tipo`."""

    nombre: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    tipo: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
    config: object = None


def configurar_o_422(conn, body: ValidacionIn) -> dict:
    """Config comprobada con el catálogo; 422 con el motivo si no vale (también la usan las plantillas)."""
    try:
        return validadores.configurar(conn, body.tipo, body.config)
    except validadores.ConfigNoValida as e:
        raise HTTPException(422, str(e)) from None


@tipos_router.get("")
def tipos():
    """Los tipos de validación disponibles y los campos de cada uno (para montar el formulario)."""
    return validadores.catalogo()


@proyectos_router.get("/{proyecto_id}/validaciones")
def listar(proyecto_id: int, conn=Depends(get_conn)):
    """Validaciones del proyecto, con su último resultado y las pruebas."""
    lista = db.list_validations(conn, proyecto_id)
    if lista is None:
        raise HTTPException(404, PROYECTO_NO_EXISTE)
    return lista


@proyectos_router.post("/{proyecto_id}/validaciones", status_code=201, dependencies=SOLO_ADMIN)
def crear(proyecto_id: int, body: ValidacionIn, conn=Depends(get_conn)):
    """Añade una validación al final de la lista del proyecto."""
    validacion = db.create_validation(conn, proyecto_id, body.nombre, body.tipo, configurar_o_422(conn, body))
    if validacion is None:
        raise HTTPException(404, PROYECTO_NO_EXISTE)
    return validacion


@router.put("/{validacion_id}", dependencies=SOLO_ADMIN)
def editar(validacion_id: int, body: ValidacionIn, conn=Depends(get_conn)):
    """Cambia nombre, tipo o configuración; el resultado anterior se borra."""
    validacion = db.update_validation(conn, validacion_id, body.nombre, body.tipo, configurar_o_422(conn, body))
    if validacion is None:
        raise HTTPException(404, NO_EXISTE)
    return validacion


@router.delete("/{validacion_id}", status_code=204, dependencies=SOLO_ADMIN)
def borrar(validacion_id: int, conn=Depends(get_conn)):
    if not db.delete_validation(conn, validacion_id):
        raise HTTPException(404, NO_EXISTE)
    return Response(status_code=204)


@router.post("/{validacion_id}/ejecutar")
def ejecutar(validacion_id: int, request: Request, conn=Depends(get_conn)):
    """Comprueba la validación contra los documentos del proyecto y guarda el resultado."""
    v = db.get_validation(conn, validacion_id)
    if v is None:
        raise HTTPException(404, NO_EXISTE)
    tipo = validadores.TIPOS.get(v["tipo"])
    if tipo is None:
        r = validadores.Resultado("error", f"Tipo de validación desconocido: {v['tipo']}")
    else:
        r = tipo.ejecutar(conn, v, request.app.state.settings)
    db.save_result(conn, validacion_id, r.estado, r.explicacion, r.pruebas, r.resumen)
    return db.get_validation(conn, validacion_id)
