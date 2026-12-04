"""Catálogo de tipos de validación: qué datos pide cada uno y cómo se ejecuta.

Para qué: que los tipos de validación no estén fijos en el código. Cada tipo es una pieza
independiente (un fichero en esta carpeta) que declara:
  - su `codigo` (lo que se guarda en `validaciones.tipo`), `nombre` y `descripcion`;
  - sus `campos`: lo que hay que rellenar (texto o número), con el que la pantalla monta el
    formulario y con el que se comprueba la configuración (`validaciones.config`, JSON);
  - `comprobar(conn, config)`: comprobaciones propias además de las de los campos (p. ej. que el
    patrón sea una expresión regular válida);
  - `ejecutar(conn, validacion, settings)`: comprueba el proyecto y devuelve un `Resultado`.

Añadir un tipo nuevo = escribir su fichero y añadirlo a `TIPOS`. La bbdd, la API y la pantalla no
cambian: la tabla guarda el código y el JSON, la API pregunta al catálogo y la pantalla pinta los
campos que este le dice (GET /api/tipos-validacion).

Quién lo usa: routers/validaciones.py.
"""

from dataclasses import asdict, dataclass, field
from typing import Literal


class ConfigNoValida(Exception):
    """La configuración no sirve para ese tipo (el mensaje se le enseña a quien la escribió)."""


@dataclass(frozen=True)
class Campo:
    """Un dato que pide un tipo. `tipo` decide cómo se pinta y se comprueba: texto o número entero."""

    nombre: str
    etiqueta: str
    tipo: Literal["texto", "entero"] = "texto"
    ayuda: str = ""
    ejemplo: str = ""
    max_longitud: int = 1000   # solo texto
    minimo: int | None = None  # solo entero


@dataclass(frozen=True)
class Resultado:
    """Lo que devuelve ejecutar: estado, explicación, trozos que lo prueban (en orden) y resumen de la IA."""

    estado: Literal["ok", "falla", "error"]
    explicacion: str
    pruebas: list[int] = field(default_factory=list)
    resumen: str | None = None


class Tipo:
    """Base de los tipos de validación. Cada tipo rellena los atributos y `ejecutar`."""

    codigo: str
    nombre: str
    descripcion: str
    campos: tuple[Campo, ...]

    def comprobar(self, conn, config: dict) -> None:
        """Comprobaciones propias del tipo; lanza ConfigNoValida si algo no vale."""

    def ejecutar(self, conn, v: dict, settings) -> Resultado:
        raise NotImplementedError


def _limpiar(tipo: Tipo, config) -> dict:
    """Config con solo los campos del tipo, sin espacios a los lados y con su tipo comprobado."""
    if not isinstance(config, dict):
        raise ConfigNoValida("La configuración tiene que ser un objeto con los campos del tipo")
    limpia = {}
    for c in tipo.campos:
        valor = config.get(c.nombre)
        if c.tipo == "texto":
            if not isinstance(valor, str) or not valor.strip():
                raise ConfigNoValida(f"Falta «{c.etiqueta}»")
            if len(valor.strip()) > c.max_longitud:
                raise ConfigNoValida(f"«{c.etiqueta}» no puede pasar de {c.max_longitud} caracteres")
            limpia[c.nombre] = valor.strip()
        else:
            if not isinstance(valor, int) or isinstance(valor, bool):
                raise ConfigNoValida(f"«{c.etiqueta}» tiene que ser un número entero")
            if c.minimo is not None and valor < c.minimo:
                raise ConfigNoValida(f"«{c.etiqueta}» tiene que ser al menos {c.minimo}")
            limpia[c.nombre] = valor
    return limpia


def configurar(conn, codigo: str, config) -> dict:
    """Config lista para guardar.

    Raises:
        ConfigNoValida: si el tipo no existe o la configuración no le sirve.
    """
    tipo = TIPOS.get(codigo)
    if tipo is None:
        raise ConfigNoValida(f"Tipo de validación desconocido: {codigo} (hay: {', '.join(TIPOS)})")
    limpia = _limpiar(tipo, config)
    tipo.comprobar(conn, limpia)
    return limpia


def catalogo() -> list[dict]:
    """Los tipos disponibles con sus campos, para la pantalla."""
    return [{"codigo": t.codigo, "nombre": t.nombre, "descripcion": t.descripcion,
             "campos": [asdict(c) for c in t.campos]} for t in TIPOS.values()]


# Al final: los tipos importan Campo, Resultado y Tipo de este mismo módulo.
from app.validadores.ia import PreguntaIA  # noqa: E402
from app.validadores.minimo import MinimoApariciones  # noqa: E402
from app.validadores.patron import Patron  # noqa: E402

TIPOS: dict[str, Tipo] = {t.codigo: t for t in (Patron(), MinimoApariciones(), PreguntaIA())}
