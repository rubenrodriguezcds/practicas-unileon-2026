"""Tipo «mínimo de apariciones»: un patrón que tiene que aparecer al menos N veces.

Para qué: requisitos del tipo «al menos 3 VLAN definidas». Cuenta APARICIONES (una línea con dos
VLAN cuenta 2), no trozos. Mismo patrón que el tipo «patrón» (sin mayúsculas ni acentos).

Es también el ejemplo de que el catálogo es dinámico: añadirlo fue escribir este fichero y una
línea en `TIPOS`, sin tocar la bbdd, la API ni la pantalla.
"""

from app import db
from app.validadores import Campo, Resultado, Tipo
from app.validadores.comun import aviso_pendientes, comprobar_patron, plural, resumir


class MinimoApariciones(Tipo):
    codigo = "minimo"
    nombre = "Mínimo de apariciones"
    descripcion = "Un patrón tiene que aparecer al menos un número de veces en los documentos."
    campos = (
        Campo("patron", "Patrón", ayuda="Expresión regular de Postgres", ejemplo="\\mVLAN\\s*\\d+"),
        Campo("minimo", "Mínimo de veces", tipo="entero", minimo=1, ejemplo="3"),
    )

    def comprobar(self, conn, config):
        comprobar_patron(conn, config["patron"])

    def ejecutar(self, conn, v, s):
        minimo = v["config"]["minimo"]
        try:
            b = db.run_pattern(conn, v["proyecto_id"], v["config"]["patron"])
        except db.PatronNoValido as e:
            return Resultado("error", f"El patrón no es una expresión regular válida: {e}")
        if not b["indexados"]:
            return Resultado("falla", "El proyecto no tiene documentos indexados" + aviso_pendientes(b["pendientes"]))
        veces = plural(b["apariciones"], "vez", "veces")
        if b["apariciones"] < minimo:
            # Se enseña dónde sí aparece (para ver qué falta), sin resumen de IA: no se cumple.
            return Resultado("falla", f"Aparece {veces}; se piden al menos {minimo}" + aviso_pendientes(b["pendientes"]),
                             b["fragmentos"])
        explicacion = f"Aparece {veces} en {plural(b['documentos'], 'documento', 'documentos')} (se piden al menos {minimo})"
        return Resultado("ok", explicacion, b["fragmentos"], resumir(conn, v, b["fragmentos"], s))
