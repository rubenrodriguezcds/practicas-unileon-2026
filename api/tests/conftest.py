"""Configuración común de los tests de la API (pytest la carga sola).

Para qué: prepara un entorno mínimo para poder importar la app y ofrece la fixture `client`
(un TestClient de FastAPI) que usan los demás ficheros de tests.

Por qué existe: app/main.py crea la app al importarse y exige las variables de entorno; aquí
se quitan las variables de la app que haya en el entorno y se ponen valores falsos, para que los
tests arranquen igual con o sin `.env` y sin Postgres. Ningún test
toca una base de datos real: los que necesitan datos la sustituyen por un doble.

Cómo se ejecuta: `cd api && pytest -q`.
"""

import os

from app.config import Settings

# Los tests no deben depender del .env de quien los ejecuta: VS Code (python.terminal.useEnvFile)
# o un `export` lo meten en el entorno y cambian los valores por defecto que se comprueban.
for campo in Settings.model_fields:
    os.environ.pop(campo.upper(), None)

# app.main crea `app` al importar y necesita las variables; los tests nunca usan este valor
for k in ("POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD"):
    os.environ.setdefault(k, "test")
for k in ("APP_SECRET", "ALTCHA_HMAC_KEY"):
    os.environ.setdefault(k, "0123456789abcdef0123456789abcdef0123456789abcdef")

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.factories import make_settings


@pytest.fixture
def client():
    """Cliente de pruebas con la app sin SPA ni base de datos."""
    return TestClient(create_app(make_settings()))
