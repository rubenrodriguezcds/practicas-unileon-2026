/**
 * Plantillas de validaciones, solo para el administrador: listado, alta y borrado.
 *
 * Para qué: los proyectos son del mismo tipo (p. ej. de red), así que lo que tiene que aparecer en su
 * documentación se define una vez en una plantilla («Proyecto de red») y se copia a cada proyecto
 * (botón «Copiar de una plantilla» en su sección de validaciones). Pulsar una plantilla lleva a su
 * ficha (PlantillaDetalle.tsx), donde se editan sus validaciones.
 *
 * Quién lo usa: App.tsx, en la ruta /plantillas, solo si el usuario es administrador; se llega desde
 * el desplegable de la cuenta (components/Layout.tsx).
 *
 * Notas: los campos llevan id («plantilla-nombre», «plantilla-descripcion») para los tests con
 * Selenium. Borrar no toca los proyectos: lo copiado son copias.
 */

import { useEffect, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router-dom'
import { createTemplate, deleteTemplate, listTemplates, type Plantilla } from '../api/client'
import ConfirmDialog from '../components/ConfirmDialog'

const mensaje = (err: unknown) => (err instanceof Error ? err.message : 'Error inesperado')
const VACIA = { nombre: '', descripcion: '' }

export default function Plantillas() {
  const [plantillas, setPlantillas] = useState<Plantilla[] | null>(null)
  const [nueva, setNueva] = useState(VACIA)
  const [borrando, setBorrando] = useState<Plantilla | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const cargar = () => listTemplates().then(setPlantillas).catch((err) => setError(mensaje(err)))

  useEffect(() => {
    listTemplates().then(setPlantillas).catch((err) => setError(mensaje(err)))
  }, [])

  async function crear(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await createTemplate({ nombre: nueva.nombre.trim(), descripcion: nueva.descripcion.trim() })
      setNueva(VACIA)
      await cargar()
    } catch (err) {
      setError(mensaje(err))
    } finally {
      setBusy(false)
    }
  }

  async function confirmarBorrado() {
    const p = borrando
    setBorrando(null)
    if (!p) return
    setError('')
    try {
      await deleteTemplate(p.id)
      await cargar()
    } catch (err) {
      setError(mensaje(err))
    }
  }

  return (
    <main className="pagina">
      <h1>Plantillas de validaciones</h1>
      <p className="hint">
        Validaciones predeterminadas que se copian a los proyectos del mismo tipo (desde la sección «Validación» de
        cada proyecto).
      </p>

      <form className="fila" onSubmit={crear} aria-label="Nueva plantilla">
        <label>
          Nombre
          <input id="plantilla-nombre" value={nueva.nombre} maxLength={100} autoComplete="off"
            onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} />
        </label>
        <label className="ancho">
          Descripción
          <input id="plantilla-descripcion" value={nueva.descripcion} maxLength={1000} autoComplete="off"
            onChange={(e) => setNueva({ ...nueva, descripcion: e.target.value })} />
        </label>
        <button type="submit" disabled={busy || !nueva.nombre.trim()}>Crear plantilla</button>
      </form>

      {error && <p role="alert" className="error">{error}</p>}

      {plantillas === null ? (
        !error && <p className="hint">Cargando…</p>
      ) : plantillas.length === 0 ? (
        <p className="hint">Todavía no hay plantillas. Crea la primera con el formulario de arriba.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Nombre</th><th>Descripción</th><th>Validaciones</th><th><span className="oculto">Acciones</span></th></tr>
          </thead>
          <tbody>
            {plantillas.map((p) => (
              <tr key={p.id}>
                <td><Link to={`/plantillas/${p.id}`}>{p.nombre}</Link></td>
                <td>{p.descripcion ?? '—'}</td>
                <td>{p.num_validaciones}</td>
                <td className="acciones">
                  <button className="peligro" disabled={busy} onClick={() => setBorrando(p)}>Borrar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ConfirmDialog
        open={borrando !== null}
        titulo={`¿Borrar la plantilla «${borrando?.nombre ?? ''}»?`}
        mensaje="Se borran sus validaciones. Los proyectos que ya la copiaron conservan sus validaciones."
        confirmar="Borrar"
        onConfirm={confirmarBorrado}
        onCancel={() => setBorrando(null)}
      />
    </main>
  )
}
