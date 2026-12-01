"""Piezas que comparten los tipos de validación: textos de las explicaciones y resumen con IA.

Quién lo usa: patron.py, minimo.py e ia.py.
"""

from app import db, llm


def plural(n: int, singular: str, plural_: str) -> str:
    return f"{n} {singular if n == 1 else plural_}"


def aviso_pendientes(n: int) -> str:
    """Un ❌ con documentos aún sin indexar no es definitivo: se avisa."""
    if not n:
        return ""
    return (f" ({plural(n, 'documento aún no está indexado', 'documentos aún no están indexados')}:"
            " vuelve a validar cuando termine)")


def lugar(t: dict) -> str:
    """«diseño_red.pdf · pág. 3» (Word no tiene páginas fijas: solo el nombre)."""
    if not t["paginas"]:
        return t["documento"]
    return f"{t['documento']} · {'pág.' if len(t['paginas']) == 1 else 'págs.'} {', '.join(map(str, t['paginas']))}"


SISTEMA_RESUMEN = (
    "Eres un revisor de documentación técnica. Te dan el nombre de una comprobación que se ha cumplido y "
    "los fragmentos de los documentos donde aparece. Escribe en JSON «resumen»: dos o tres frases cortas "
    "en español con lo que se ha encontrado y en qué documentos, citándolos por su NOMBRE y nunca por "
    "un número, usando SOLO lo que dicen los fragmentos."
)
ESQUEMA_RESUMEN = {"type": "object", "properties": {"resumen": {"type": "string"}}, "required": ["resumen"]}
TROZOS_RESUMEN = 5  # basta para resumir; menos que leer = antes (sin GPU, leer es lo lento)


def resumir(conn, v: dict, pruebas: list[int], s) -> str | None:
    """Resumen corto de la IA de dónde aparece lo que pide `v`; None si la IA falla o no dice nada.

    Lo usan los tipos que deciden sin IA (patrones): el ✅/❌ no depende de que la IA responda.
    """
    trozos = db.get_fragments(conn, pruebas[:TROZOS_RESUMEN])
    if not trozos:
        return None
    fragmentos = "\n\n".join(f"{lugar(t)}\n{t['texto']}" for t in trozos)
    mensajes = [{"role": "system", "content": SISTEMA_RESUMEN},
                {"role": "user", "content": f"Comprobación: {v['nombre']}\n\nFragmentos:\n\n{fragmentos}"}]
    try:
        resumen = llm.chat_json(s.ollama_url, s.chat_modelo, mensajes, ESQUEMA_RESUMEN).get("resumen")
    except llm.LLMError:
        return None
    if not isinstance(resumen, str):
        return None
    return resumen.strip() or None


def comprobar_patron(conn, patron: str, etiqueta: str = "Patrón") -> None:
    """ConfigNoValida si Postgres no acepta el patrón (es quien lo ejecuta, y su sintaxis no es la de Python)."""
    from app.validadores import ConfigNoValida

    if motivo := db.patron_valido(conn, patron):
        raise ConfigNoValida(f"El patrón no es una expresión regular válida: {motivo}")
