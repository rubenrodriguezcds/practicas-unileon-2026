"""Tipo «patrón»: una expresión regular que tiene que aparecer en los documentos del proyecto.

Exacto e instantáneo: Postgres la busca en el texto de los trozos ya indexados, sin distinguir
mayúsculas ni acentos («migracion» encuentra «MIGRACIÓN»). Si aparece, las pruebas son el primer
trozo de cada documento y la IA escribe un resumen corto; el ✅/❌ lo decide solo el patrón.
Si no aparece y quedan documentos sin indexar, la explicación lo avisa (ese ❌ no es definitivo).
"""

from app import db
from app.validadores import Campo, Resultado, Tipo
from app.validadores.comun import aviso_pendientes, comprobar_patron, plural, resumir


class Patron(Tipo):
    codigo = "patron"
    nombre = "Patrón de texto"
    descripcion = "Tiene que aparecer un texto o expresión regular (sin distinguir mayúsculas ni acentos)."
    campos = (Campo("patron", "Patrón", ayuda="Expresión regular de Postgres", ejemplo="\\mVLAN\\s*\\d+"),)

    def comprobar(self, conn, config):
        comprobar_patron(conn, config["patron"])

    def ejecutar(self, conn, v, s):
        try:
            b = db.run_pattern(conn, v["proyecto_id"], v["config"]["patron"])
        except db.PatronNoValido as e:
            return Resultado("error", f"El patrón no es una expresión regular válida: {e}")
        if not b["trozos"]:
            texto = ("El proyecto no tiene documentos indexados" if not b["indexados"]
                     else "No aparece en ningún documento del proyecto")
            return Resultado("falla", texto + aviso_pendientes(b["pendientes"]))
        explicacion = (f"Aparece en {plural(b['trozos'], 'trozo', 'trozos')} de "
                       f"{plural(b['documentos'], 'documento', 'documentos')}")
        return Resultado("ok", explicacion, b["fragmentos"], resumir(conn, v, b["fragmentos"], s))

