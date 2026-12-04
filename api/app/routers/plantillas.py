"""Plantillas de validaciones: /api/plantillas, y copiarlas a un proyecto.

Para qué: los proyectos son del mismo tipo (p. ej. de red), así que lo que tiene que aparecer en su
documentación se define una vez en una plantilla («Proyecto de red») y se copia al proyecto, al
crearlo (`plantilla_id` en POST /api/proyectos) o después (desde-plantilla).

Contrato:
  GET    /api/plantillas                          → 200 [plantilla] por nombre
  POST   /api/plantillas                          {"nombre","descripcion"} → 201 plantilla · 409 · 422
  GET    /api/plantillas/{id}                     → 200 plantilla + "validaciones" en orden · 404
  PUT    /api/plantillas/{id}                     {"nombre","descripcion"} → 200 plantilla · 404 · 409 · 422
  DELETE /api/plantillas/{id}                     → 204 · 404
  POST   /api/plantillas/{id}/validaciones        {"nombre","tipo","config"} → 201 · 404 · 422
  PUT    /api/plantillas/{id}/validaciones/{vid}  {"nombre","tipo","config"} → 200 · 404 · 422
  DELETE /api/plantillas/{id}/validaciones/{vid}  → 204 · 404
  POST   /api/proyectos/{id}/validaciones/desde-plantilla  {"plantilla_id"} → 201 [validación del
         proyecto] (todas, con las copiadas al final) · 404 proyecto o plantilla · 422
  plantilla = {"id","nombre","descripcion","num_validaciones"}
  En todos: 401 sin sesión · 403 si no es administrador · 503 bbdd caída.

Decisiones:
  - Las validaciones de una plantilla se comprueban con el MISMO catálogo que las de los proyectos
    (app/validadores/): mismos tipos, mismos campos, mismos 422.
  - Se COPIAN, no se enlazan: cambiar o borrar la plantilla luego no toca los proyectos.
  - Una validación solo se edita o borra desde su plantilla (404 desde otra).

Quién lo usa: main.py lo registra; usa db.py, deps.py y routers/validaciones.py (ValidacionIn y el catálogo).
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, StringConstraints, field_validator

from app import db
from app.db import get_conn
from app.deps import require_admin
from app.routers.validaciones import ValidacionIn, configurar_o_422

router = APIRouter(prefix="/api/plantillas", dependencies=[Depends(require_admin)])
proyectos_router = APIRouter(prefix="/api/proyectos", dependencies=[Depends(require_admin)])

NO_EXISTE = "La plantilla no existe"
VALIDACION_NO_EXISTE = "La validación no existe en esta plantilla"
DUPLICADO = "Ya existe una plantilla con ese nombre"


class PlantillaIn(BaseModel):
    nombre: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    descripcion: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=1000)] = None

    @field_validator("descripcion")
    @classmethod
    def vacia_es_none(cls, v):
        return v or None


class CopiarIn(BaseModel):
    plantilla_id: int


@router.get("")
def listar(conn=Depends(get_conn)):
    return db.list_templates(conn)


@router.post("", status_code=201)
def crear(body: PlantillaIn, conn=Depends(get_conn)):
    try:
        return db.create_template(conn, body.nombre, body.descripcion)
    except db.NombreDuplicado:
        raise HTTPException(409, DUPLICADO) from None


@router.get("/{plantilla_id}")
def detalle(plantilla_id: int, conn=Depends(get_conn)):
    plantilla = db.get_template(conn, plantilla_id)
    if plantilla is None:
        raise HTTPException(404, NO_EXISTE)
    return plantilla


@router.put("/{plantilla_id}")
def editar(plantilla_id: int, body: PlantillaIn, conn=Depends(get_conn)):
    try:
        plantilla = db.update_template(conn, plantilla_id, body.nombre, body.descripcion)
    except db.NombreDuplicado:
        raise HTTPException(409, DUPLICADO) from None
    if plantilla is None:
        raise HTTPException(404, NO_EXISTE)
    return plantilla


@router.delete("/{plantilla_id}", status_code=204)
def borrar(plantilla_id: int, conn=Depends(get_conn)):
    if not db.delete_template(conn, plantilla_id):
        raise HTTPException(404, NO_EXISTE)
    return Response(status_code=204)


@router.post("/{plantilla_id}/validaciones", status_code=201)
def anadir_validacion(plantilla_id: int, body: ValidacionIn, conn=Depends(get_conn)):
    validacion = db.add_template_validation(conn, plantilla_id, body.nombre, body.tipo, configurar_o_422(conn, body))
    if validacion is None:
        raise HTTPException(404, NO_EXISTE)
    return validacion


@router.put("/{plantilla_id}/validaciones/{validacion_id}")
def editar_validacion(plantilla_id: int, validacion_id: int, body: ValidacionIn, conn=Depends(get_conn)):
    validacion = db.update_template_validation(conn, plantilla_id, validacion_id, body.nombre, body.tipo,
                                               configurar_o_422(conn, body))
    if validacion is None:
        raise HTTPException(404, VALIDACION_NO_EXISTE)
    return validacion


@router.delete("/{plantilla_id}/validaciones/{validacion_id}", status_code=204)
def borrar_validacion(plantilla_id: int, validacion_id: int, conn=Depends(get_conn)):
    if not db.delete_template_validation(conn, plantilla_id, validacion_id):
        raise HTTPException(404, VALIDACION_NO_EXISTE)
    return Response(status_code=204)


@proyectos_router.post("/{proyecto_id}/validaciones/desde-plantilla", status_code=201)
def copiar(proyecto_id: int, body: CopiarIn, conn=Depends(get_conn)):
    """Copia las validaciones de la plantilla al final de las del proyecto y devuelve todas."""
    if db.copy_template(conn, proyecto_id, body.plantilla_id) is None:
        raise HTTPException(404, "El proyecto o la plantilla no existen")
    return db.list_validations(conn, proyecto_id)
