"""Endpoints del captcha: GET /api/captcha (reto ALTCHA nuevo para el widget del navegador) y
GET /api/captcha/estado → {"activo": bool}.

Para qué: el componente Captcha del frontend (frontend/src/components/Captcha.tsx) pide el reto al
montarse y cada vez que se reinicia tras un fallo; Login y Reseteo preguntan el estado para no
pintar el widget cuando el captcha está desactivado.

Quién lo usa: main.py lo registra; la lógica está en app/captcha.py.
"""

from fastapi import APIRouter, Request, Response

from app.captcha import new_challenge

router = APIRouter(prefix="/api")


@router.get("/captcha")
def captcha(request: Request, response: Response) -> dict:
    """Devuelve un reto firmado que caduca en 5 minutos."""
    response.headers["Cache-Control"] = "no-store"  # cada petición, un reto distinto
    return new_challenge(request.app.state.settings)


@router.get("/captcha/estado")
def estado(request: Request, response: Response) -> dict:
    """Si el captcha está activo. Con ALTCHA_ENABLED=false (tests, desarrollo) la API no lo comprueba,
    y la web lo pregunta aquí para no pintar el widget ni esperar a resolverlo (los tests de Selenium
    no pueden, ni deben, resolverlo)."""
    response.headers["Cache-Control"] = "no-store"
    return {"activo": request.app.state.settings.altcha_enabled}
