"""Tipo «pregunta a la IA»: un modelo de lenguaje decide si los documentos responden SÍ a una pregunta.

Cómo: se buscan los 5 trozos del proyecto más parecidos a la pregunta (la búsqueda híbrida del
buscador) y se le pasan al modelo los que pasan `VALIDACION_UMBRAL` (o que coinciden por palabras).
El modelo responde en JSON {cumple, trozos, explicacion, resumen} (llm.py): los números de TODOS
los trozos que lo demuestran y un resumen corto para el desplegable.

Reglas para que no apruebe sin pruebas: si ningún trozo pasa el umbral, ❌ sin preguntarle; «sí»
sin citar ningún trozo válido, ❌; las pruebas guardadas son los trozos reales que cita, no su texto.
Ollama caído o una respuesta con otra forma → «error» con el motivo.
"""

from app import db, embeddings, llm
from app.validadores import Campo, Resultado, Tipo
from app.validadores.comun import aviso_pendientes, lugar

TROZOS = 5
SISTEMA = (
    "Eres un revisor de documentación técnica. Te dan una pregunta sobre un proyecto y unos fragmentos "
    "numerados de sus documentos. Decide si los fragmentos muestran que la respuesta es SÍ, usando SOLO "
    "lo que dicen los fragmentos. Responde en JSON: «cumple» (true o false); «trozos» (la lista con los "
    "números de TODOS los fragmentos que lo demuestran, vacía si ninguno); «explicacion» (una frase en "
    "español); y «resumen» (dos o tres frases cortas: qué se ha encontrado y en qué documentos, citando "
    "los documentos por su NOMBRE y nunca por el número del fragmento; vacío si no se cumple). Si ningún "
    "fragmento lo muestra claramente, cumple es false y trozos está vacía."
)
ESQUEMA = {
    "type": "object",
    "properties": {"cumple": {"type": "boolean"}, "trozos": {"type": "array", "items": {"type": "integer"}},
                   "explicacion": {"type": "string"}, "resumen": {"type": "string"}},
    "required": ["cumple", "trozos", "explicacion", "resumen"],
}
FORMATO_RARO = "La IA no respondió en el formato esperado"


class PreguntaIA(Tipo):
    codigo = "ia"
    nombre = "Pregunta a la IA"
    descripcion = "La IA lee los documentos y decide si responden SÍ a la pregunta, citando dónde lo ha visto."
    campos = (Campo("pregunta", "Pregunta", ejemplo="¿Está definida la tabla de rutas?"),)

    def ejecutar(self, conn, v, s):
        pregunta = v["config"]["pregunta"]
        cuentas = db.document_counts(conn, v["proyecto_id"])
        aviso = aviso_pendientes(cuentas["pendientes"])
        if not cuentas["indexados"]:
            return Resultado("falla", "El proyecto no tiene documentos indexados" + aviso)
        try:
            vector = embeddings.vectorizar_pregunta(pregunta, s.ollama_url, s.embeddings_modelo)
        except embeddings.EmbeddingsError as e:
            return Resultado("error", str(e))
        trozos = [t for t in db.search_fragments(conn, vector, pregunta, v["proyecto_id"], TROZOS)
                  if (t["puntuacion_vector"] or 0) >= s.validacion_umbral or t["puntuacion_texto"] is not None]
        if not trozos:
            return Resultado("falla", "No aparece en ningún documento del proyecto (ningún trozo se parece lo suficiente)"
                             + aviso)
        fragmentos = "\n\n".join(f"[{i}] {lugar(t)}\n{t['texto']}" for i, t in enumerate(trozos, 1))
        mensajes = [{"role": "system", "content": SISTEMA},
                    {"role": "user", "content": f"Fragmentos:\n\n{fragmentos}\n\nPregunta: {pregunta}"}]
        try:
            r = llm.chat_json(s.ollama_url, s.chat_modelo, mensajes, ESQUEMA)
        except llm.LLMError as e:
            return Resultado("error", str(e))
        cumple, citados, explicacion, resumen = (r.get(k) for k in ("cumple", "trozos", "explicacion", "resumen"))
        if not (isinstance(cumple, bool) and isinstance(citados, list) and isinstance(explicacion, str)
                and isinstance(resumen, str)
                and all(isinstance(n, int) and not isinstance(n, bool) for n in citados)):
            return Resultado("error", FORMATO_RARO)
        if not cumple:
            return Resultado("falla", explicacion.strip() + aviso)
        # Solo valen los números de trozos que se le pasaron; en su orden y sin repetir.
        pruebas = list(dict.fromkeys(trozos[n - 1]["fragmento_id"] for n in citados if 1 <= n <= len(trozos)))
        if not pruebas:
            return Resultado("falla", "La IA dijo que sí, pero no indicó en qué trozo lo encontró")
        return Resultado("ok", explicacion.strip(), pruebas, resumen.strip() or None)
