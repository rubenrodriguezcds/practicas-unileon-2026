/**
 * Sección «Validación» de la ficha del proyecto: qué tiene que aparecer en sus documentos y si aparece.
 *
 * Para qué: el director de proyectos define validaciones («aparecen las VLAN», «está la tabla de
 * rutas»…) y ve de un vistazo cuáles se cumplen (✓ verde), cuáles no (✗ rojo) y cuáles fallaron al
 * comprobarse (! ámbar), con la explicación y, al desplegar, todos los documentos donde aparece (las
 * pruebas) y, en las de IA, un resumen corto. Así puede
 * rechazar un proyecto con la documentación incompleta. Diseño en
 * docs/superpowers/specs/2026-11-27-validaciones-design.md.
 *
 * Quién lo usa: pages/ProyectoDetalle.tsx, debajo de los documentos.
 *
 * Notas:
 *  - Un usuario que no es administrador ve las validaciones y puede validarlas (comprobar no cambia
 *    nada), pero no añadir, editar, borrar ni copiar de una plantilla (la API también lo impide con 403).
 *  - «Validar todo» las ejecuta DE UNA EN UNA (una petición cada una): las de IA tardan ~1 min y
 *    una sola petición para todas se cortaría. Si una falla (p. ej. Ollama caído), lo muestra en
 *    su fila y sigue con la siguiente.
 *  - El mismo formulario sirve para añadir y para editar; editar borra el resultado (lo hace la API).
 *  - Los tipos de validación y sus campos vienen del catálogo de la API (listValidationTypes): el
 *    formulario pinta los campos del tipo elegido (texto o número, con id «validacion-<campo>»), así
 *    que un tipo nuevo en la API aparece aquí sin tocar esta pantalla.
 */

import { useEffect, useState } from 'react'
import {
  copyTemplate, createValidation, deleteValidation, listTemplates, listValidations, listValidationTypes, runValidation,
  updateValidation, type Plantilla, type ResultadoValidacion, type TipoValidacion, type Validacion, type ValidacionIn,
} from '../api/client'
import ConfirmDialog from './ConfirmDialog'
import FormularioValidacion, { ConfigValidacion } from './FormularioValidacion'

const mensaje = (err: unknown) => (err instanceof Error ? err.message : 'Error inesperado')


/** Copia de `errores` sin el de la validación `id`. */
function sinError(errores: Record<number, string>, id: number) {
  const copia = { ...errores }
  delete copia[id]
  return copia
}

/** Trazo de cada icono de estado (viewBox 0 0 16 16), dentro de un círculo de su color (index.css). */
const TRAZOS = {
  ok: 'M4.5 8.3l2.3 2.3 4.7-5',
  falla: 'M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6',
  error: 'M8 4.3v4.6M8 11.6v.1',
  sin: 'M5 8h6',
}

/** Icono del estado, con su texto para lectores de pantalla. */
function Estado({ v, error }: { v: Validacion; error?: string }) {
  const [clase, texto] = (error ? ['error', 'Error']
    : !v.resultado ? ['sin', 'Sin validar']
    : { ok: ['ok', 'Cumple'], falla: ['falla', 'No cumple'], error: ['error', 'Error'] }[v.resultado.estado]) as [keyof typeof TRAZOS, string]
  return (
    <span role="img" aria-label={texto} title={texto} className={`icono-estado ${clase}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d={TRAZOS[clase]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

/** «diseño_red.pdf · pág. 3» (Word no tiene páginas fijas: solo el nombre). */
function lugar(p: { documento: string; paginas: number[] }) {
  if (p.paginas.length === 0) return p.documento
  return `${p.documento} · ${p.paginas.length === 1 ? 'pág.' : 'págs.'} ${p.paginas.join(', ')}`
}

/** Desplegable con el resumen de la IA (si lo hay) y todos los documentos donde aparece. */
function Pruebas({ resultado }: { resultado: ResultadoValidacion }) {
  const { pruebas, resumen } = resultado
  const documentos = new Set(pruebas.map((p) => p.documento_id)).size
  return (
    <details>
      <summary>
        {pruebas.length === 1 ? lugar(pruebas[0])
          : documentos === 1 ? `${pruebas[0].documento} · ${pruebas.length} trozos`
          : `Visto en ${documentos} documentos`}
      </summary>
      {resumen && <p className="resumen-ia">{resumen}</p>}
      <ul className="pruebas">
        {pruebas.map((p, i) => (
          <li key={i}>
            {pruebas.length > 1 && <strong>{lugar(p)}</strong>}
            <p>{p.texto}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** @param props.admin si el usuario es administrador: solo él añade, edita, borra y copia plantillas. */
export default function Validaciones({ proyectoId, admin = true }: { proyectoId: number; admin?: boolean }) {
  const [validaciones, setValidaciones] = useState<Validacion[] | null>(null)
  const [tipos, setTipos] = useState<TipoValidacion[]>([])
  const [plantillas, setPlantillas] = useState<Plantilla[]>([])
  const [plantilla, setPlantilla] = useState('')
  const [ok, setOk] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const [borrando, setBorrando] = useState<Validacion | null>(null)
  const [errores, setErrores] = useState<Record<number, string>>({})  // fallo al ejecutar, por validación
  const [progreso, setProgreso] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listValidationTypes().then(setTipos).catch((err) => setError(mensaje(err)))
    if (admin) listTemplates().then(setPlantillas).catch(() => setPlantillas([]))  // sin plantillas, no se ofrece copiar
    listValidations(proyectoId).then(setValidaciones).catch((err) => setError(mensaje(err)))
  }, [proyectoId, admin])

  const reemplazar = (v: Validacion) => setValidaciones((vs) => (vs ?? []).map((x) => (x.id === v.id ? v : x)))

  /** Ejecuta una validación; si falla, guarda el motivo en su fila. */
  async function ejecutar(id: number) {
    setErrores((e) => sinError(e, id))
    try {
      reemplazar(await runValidation(id))
    } catch (err) {
      setErrores((e) => ({ ...e, [id]: mensaje(err) }))
    }
  }

  async function validarUna(id: number) {
    setBusy(true)
    await ejecutar(id)
    setBusy(false)
  }

  async function validarTodo() {
    const ids = (validaciones ?? []).map((v) => v.id)
    setBusy(true)
    setOk('')
    for (const [i, id] of ids.entries()) {
      setProgreso(`Validando ${i + 1} de ${ids.length}…`)
      await ejecutar(id)
    }
    setProgreso('')
    setBusy(false)
  }

  /** Guarda la validación del formulario (nueva o la que se edita); true si fue bien. */
  async function guardar(datos: ValidacionIn): Promise<boolean> {
    setBusy(true)
    setError('')
    setOk('')
    try {
      if (editando === null) {
        const nueva = await createValidation(proyectoId, datos)
        setValidaciones((vs) => [...(vs ?? []), nueva])
      } else {
        reemplazar(await updateValidation(editando, datos))
        setErrores((e) => sinError(e, editando))
        setEditando(null)
      }
      return true
    } catch (err) {
      setError(mensaje(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Copia las validaciones de la plantilla elegida al final de las del proyecto. */
  async function copiar() {
    const p = plantillas.find((x) => x.id === Number(plantilla))
    if (!p) return
    setBusy(true)
    setError('')
    setOk('')
    try {
      setValidaciones(await copyTemplate(proyectoId, p.id))
      setOk(p.num_validaciones === 1 ? `Se ha copiado 1 validación de «${p.nombre}».`
        : `Se han copiado ${p.num_validaciones} validaciones de «${p.nombre}».`)
      setPlantilla('')
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setBusy(false)
    }
  }

  async function confirmarBorrado() {
    const v = borrando
    setBorrando(null)
    if (!v) return
    try {
      await deleteValidation(v.id)
      setValidaciones((vs) => (vs ?? []).filter((x) => x.id !== v.id))
    } catch (err) {
      setError(mensaje(err))
    }
  }

  const editada = (validaciones ?? []).find((v) => v.id === editando) ?? null

  const lista = validaciones ?? []
  const validadas = lista.filter((v) => v.resultado)
  const cumplen = validadas.filter((v) => v.resultado?.estado === 'ok').length
  const sinValidar = lista.length - validadas.length

  return (
    <section className="validaciones" aria-labelledby="titulo-validacion">
      <h2 id="titulo-validacion">Validación</h2>
      <p className="hint">
        Lo que tiene que aparecer en los documentos del proyecto para darlo por completo. Los patrones no distinguen
        mayúsculas ni acentos; las preguntas las responde la IA citando el trozo.
      </p>

      {error && <p id="validaciones-error" role="alert" className="error">{error}</p>}
      {ok && <p id="validaciones-ok" role="status" className="ok">{ok}</p>}

      {validaciones === null ? (
        !error && <p className="hint">Cargando…</p>
      ) : (
        <>
          <div className="barra-acciones">
            {lista.length > 0 && (
              <p className="resumen">
                {validadas.length > 0 ? `${cumplen} de ${lista.length} cumplen` : 'Sin validar'}
                {validadas.length > 0 && sinValidar > 0 && ` · ${sinValidar} sin validar`}
              </p>
            )}
            {progreso && <span role="status" className="hint">{progreso}</span>}
            <button id="validaciones-validar-todo" onClick={validarTodo} disabled={busy || lista.length === 0}>Validar todo</button>
          </div>

          {lista.length === 0 ? (
            <p className="hint">Este proyecto todavía no tiene validaciones.</p>
          ) : (
            <table className="tarjetas">
              <thead>
                <tr><th><span className="oculto">Estado</span></th><th>Validación</th><th>Resultado</th><th><span className="oculto">Acciones</span></th></tr>
              </thead>
              <tbody>
                {lista.map((v) => (
                  <tr key={v.id} id={`validacion-${v.id}`}>
                    <td className="estado"><Estado v={v} error={errores[v.id]} /></td>
                    <td>
                      <strong>{v.nombre}</strong>
                      <br /><ConfigValidacion tipos={tipos} tipo={v.tipo} config={v.config} />
                    </td>
                    <td>
                      {errores[v.id] ? <span className="error">{errores[v.id]}</span> : v.resultado?.explicacion}
                      {!errores[v.id] && v.resultado && v.resultado.pruebas.length > 0 && (
                        <Pruebas resultado={v.resultado} />
                      )}
                    </td>
                    <td className="acciones">
                      <button id={`validacion-validar-${v.id}`} className="secundario" disabled={busy} onClick={() => validarUna(v.id)}>Validar</button>
                      {admin && <button id={`validacion-editar-${v.id}`} className="secundario" disabled={busy} onClick={() => setEditando(v.id)}>Editar</button>}
                      {admin && <button id={`validacion-borrar-${v.id}`} className="peligro" disabled={busy} onClick={() => setBorrando(v)}>Borrar</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {admin && (
            <FormularioValidacion
              key={editando ?? 'nueva'}
              tipos={tipos}
              inicial={editada}
              busy={busy}
              onGuardar={guardar}
              onCancelar={() => setEditando(null)}
            />
          )}

          {admin && plantillas.length > 0 && (
            <div className="fila copiar-plantilla">
              <label className="ancho">
                Copiar de una plantilla
                <select id="validacion-plantilla" value={plantilla} onChange={(e) => setPlantilla(e.target.value)}>
                  <option value="">Elige una plantilla…</option>
                  {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.num_validaciones})</option>)}
                </select>
              </label>
              <button id="validacion-copiar" type="button" className="secundario" disabled={busy || !plantilla} onClick={copiar}>Copiar</button>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={borrando !== null}
        titulo={`¿Borrar la validación «${borrando?.nombre ?? ''}»?`}
        mensaje="Se borra también su último resultado."
        confirmar="Borrar"
        onConfirm={confirmarBorrado}
        onCancel={() => setBorrando(null)}
        id="confirmar-borrar-validacion"
      />
    </section>
  )
}
