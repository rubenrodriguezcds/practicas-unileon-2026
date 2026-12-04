/**
 * Ficha de una plantilla de validaciones, solo para el administrador: sus datos y sus validaciones.
 *
 * Para qué: cambiar el nombre y la descripción de la plantilla, y añadir, editar y borrar las
 * validaciones que se copiarán a los proyectos. Usa el mismo formulario dinámico que las validaciones
 * de un proyecto (components/FormularioValidacion.tsx): los tipos y sus campos salen del catálogo.
 *
 * Quién lo usa: App.tsx, en la ruta /plantillas/:id, solo si el usuario es administrador. Se llega
 * desde el listado (Plantillas.tsx).
 *
 * Notas: aquí no se ejecutan las validaciones (no hay documentos): eso se hace en cada proyecto, una
 * vez copiadas. Tras cada cambio se vuelve a pedir la plantilla, para que el orden sea el del servidor.
 */

import { useEffect, useState, type SubmitEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  addTemplateValidation, deleteTemplateValidation, getTemplate, listValidationTypes, updateTemplate,
  updateTemplateValidation, type PlantillaDetalle as Detalle, type TipoValidacion, type ValidacionIn,
  type ValidacionPlantilla,
} from '../api/client'
import ConfirmDialog from '../components/ConfirmDialog'
import FormularioValidacion, { ConfigValidacion } from '../components/FormularioValidacion'

const mensaje = (err: unknown) => (err instanceof Error ? err.message : 'Error inesperado')

export default function PlantillaDetalle() {
  const id = Number(useParams().id)
  const [plantilla, setPlantilla] = useState<Detalle | null>(null)
  const [datos, setDatos] = useState({ nombre: '', descripcion: '' })
  const [tipos, setTipos] = useState<TipoValidacion[]>([])
  const [editando, setEditando] = useState<number | null>(null)
  const [borrando, setBorrando] = useState<ValidacionPlantilla | null>(null)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState(false)

  function mostrar(p: Detalle) {
    setPlantilla(p)
    setDatos({ nombre: p.nombre, descripcion: p.descripcion ?? '' })
  }

  useEffect(() => {
    getTemplate(id).then(mostrar).catch((err) => setError(mensaje(err)))
    listValidationTypes().then(setTipos).catch((err) => setError(mensaje(err)))
  }, [id])

  async function guardarDatos(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setOk('')
    try {
      await updateTemplate(id, { nombre: datos.nombre.trim(), descripcion: datos.descripcion.trim() })
      mostrar(await getTemplate(id))
      setOk('Cambios guardados.')
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setBusy(false)
    }
  }

  async function guardarValidacion(v: ValidacionIn): Promise<boolean> {
    setBusy(true)
    setError('')
    setOk('')
    try {
      if (editando === null) await addTemplateValidation(id, v)
      else await updateTemplateValidation(id, editando, v)
      setEditando(null)
      mostrar(await getTemplate(id))
      return true
    } catch (err) {
      setError(mensaje(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function confirmarBorrado() {
    const v = borrando
    setBorrando(null)
    if (!v) return
    setError('')
    try {
      await deleteTemplateValidation(id, v.id)
      mostrar(await getTemplate(id))
    } catch (err) {
      setError(mensaje(err))
    }
  }

  if (!plantilla) {
    return (
      <main className="pagina">
        <Link to="/plantillas">← Plantillas</Link>
        {error ? <p role="alert" className="error">{error}</p> : <p className="hint">Cargando…</p>}
      </main>
    )
  }

  const editada = plantilla.validaciones.find((v) => v.id === editando) ?? null

  return (
    <main className="pagina">
      <Link to="/plantillas">← Plantillas</Link>
      <h1>{plantilla.nombre}</h1>

      <form className="fila" onSubmit={guardarDatos} aria-label="Datos de la plantilla">
        <label>
          Nombre
          <input id="plantilla-nombre" value={datos.nombre} maxLength={100} autoComplete="off"
            onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} />
        </label>
        <label className="ancho">
          Descripción
          <input id="plantilla-descripcion" value={datos.descripcion} maxLength={1000} autoComplete="off"
            onChange={(e) => setDatos({ ...datos, descripcion: e.target.value })} />
        </label>
        <button type="submit" disabled={busy || !datos.nombre.trim()}>Guardar</button>
      </form>

      {error && <p role="alert" className="error">{error}</p>}
      {ok && <p role="status" className="ok">{ok}</p>}

      <section className="validaciones" aria-labelledby="titulo-validaciones-plantilla">
        <h2 id="titulo-validaciones-plantilla">Validaciones</h2>
        <p className="hint">Se copian a los proyectos desde su sección «Validación». Aquí no se ejecutan.</p>
        {plantilla.validaciones.length === 0 ? (
          <p className="hint">Esta plantilla todavía no tiene validaciones.</p>
        ) : (
          <table className="tarjetas">
            <thead><tr><th>Validación</th><th><span className="oculto">Acciones</span></th></tr></thead>
            <tbody>
              {plantilla.validaciones.map((v) => (
                <tr key={v.id}>
                  <td>
                    <strong>{v.nombre}</strong>
                    <br /><ConfigValidacion tipos={tipos} tipo={v.tipo} config={v.config} />
                  </td>
                  <td className="acciones">
                    <button className="secundario" disabled={busy} onClick={() => setEditando(v.id)}>Editar</button>
                    <button className="peligro" disabled={busy} onClick={() => setBorrando(v)}>Borrar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <FormularioValidacion
          key={editando ?? 'nueva'}
          tipos={tipos}
          inicial={editada}
          busy={busy}
          onGuardar={guardarValidacion}
          onCancelar={() => setEditando(null)}
        />
      </section>

      <ConfirmDialog
        open={borrando !== null}
        titulo={`¿Borrar la validación «${borrando?.nombre ?? ''}» de la plantilla?`}
        mensaje="Los proyectos que ya la copiaron la conservan."
        confirmar="Borrar"
        onConfirm={confirmarBorrado}
        onCancel={() => setBorrando(null)}
      />
    </main>
  )
}
