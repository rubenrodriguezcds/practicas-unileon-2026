/**
 * Formulario de una validación (añadir o editar), con los campos del tipo elegido, y cómo se ve su configuración.
 *
 * Para qué: lo comparten la sección de validaciones de cada proyecto (Validaciones.tsx) y la ficha de
 * una plantilla (pages/PlantillaDetalle.tsx), para que un tipo nuevo del catálogo aparezca en los dos
 * sitios sin tocar ninguno.
 *
 * Cómo: los tipos y sus campos vienen del catálogo de la API (listValidationTypes). Se pinta un campo
 * por cada uno del tipo elegido (texto o número, con id «validacion-<campo>» para los tests con
 * Selenium); cambiar de tipo vacía los campos. Los números se envían como números.
 *
 * Quién lo usa: components/Validaciones.tsx y pages/PlantillaDetalle.tsx.
 *
 * Notas: para editar otra validación o volver a «nueva», el padre cambia la `key` del componente: así
 * el formulario empieza de cero con los datos de `inicial` sin copiar props en el estado.
 */

import { useState, type SubmitEvent } from 'react'
import type { TipoValidacion, ValidacionIn } from '../api/client'

/** Lo que se está escribiendo: los valores van como texto hasta enviarlos. */
type Formulario = { nombre: string; tipo: string; valores: Record<string, string> }

const desde = (v: ValidacionIn): Formulario => ({
  nombre: v.nombre, tipo: v.tipo, valores: Object.fromEntries(Object.entries(v.config).map(([k, x]) => [k, String(x)])),
})

/**
 * @param props.inicial la validación que se edita, o null para una nueva.
 * @param props.onGuardar recibe los datos listos para la API; devuelve true si se guardó (entonces una
 *   nueva vacía el formulario).
 */
export default function FormularioValidacion({ tipos, inicial, busy, onGuardar, onCancelar }: {
  tipos: TipoValidacion[]
  inicial: ValidacionIn | null
  busy: boolean
  onGuardar: (v: ValidacionIn) => Promise<boolean>
  onCancelar?: () => void
}) {
  const [form, setForm] = useState<Formulario>(() => (inicial ? desde(inicial) : { nombre: '', tipo: '', valores: {} }))
  // Sin tipo elegido (nueva validación): el primero del catálogo, en cuanto llega.
  const tipo = tipos.find((t) => t.codigo === form.tipo) ?? (inicial ? undefined : tipos[0])
  const codigo = tipo?.codigo ?? form.tipo
  const completo = !!form.nombre.trim() && !!tipo && tipo.campos.every((c) => (form.valores[c.nombre] ?? '').trim() !== '')

  async function enviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!tipo) return
    const config = Object.fromEntries(tipo.campos.map((c) => {
      const valor = (form.valores[c.nombre] ?? '').trim()
      return [c.nombre, c.tipo === 'entero' ? Number(valor) : valor]
    }))
    if (await onGuardar({ nombre: form.nombre.trim(), tipo: tipo.codigo, config }) && !inicial) {
      setForm({ nombre: '', tipo: tipo.codigo, valores: {} })
    }
  }

  return (
    <>
      <form className="fila" onSubmit={enviar} aria-label={inicial ? 'Editar validación' : 'Nueva validación'}>
        <label>
          Nombre
          <input id="validacion-nombre" value={form.nombre} maxLength={200} autoComplete="off"
            onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </label>
        <label>
          Tipo
          <select id="validacion-tipo" value={codigo} onChange={(e) => setForm({ ...form, tipo: e.target.value, valores: {} })}>
            {tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}
          </select>
        </label>
        {(tipo?.campos ?? []).map((c) => (
          <label key={`${codigo}-${c.nombre}`} className={c.tipo === 'texto' ? 'ancho' : undefined}>
            {c.etiqueta}
            <input id={`validacion-${c.nombre}`} type={c.tipo === 'entero' ? 'number' : 'text'}
              min={c.minimo ?? undefined} maxLength={c.tipo === 'texto' ? c.max_longitud : undefined}
              value={form.valores[c.nombre] ?? ''} autoComplete="off" title={c.ayuda || undefined}
              placeholder={c.ejemplo ? `p. ej. ${c.ejemplo}` : undefined}
              onChange={(e) => setForm({ ...form, valores: { ...form.valores, [c.nombre]: e.target.value } })} />
          </label>
        ))}
        <button id="validacion-guardar" type="submit" disabled={busy || !completo}>{inicial ? 'Guardar' : 'Añadir'}</button>
        {inicial && onCancelar && <button id="validacion-cancelar" type="button" className="secundario" onClick={onCancelar}>Cancelar</button>}
      </form>
      {tipo && <p className="hint">{tipo.descripcion}</p>}
    </>
  )
}

/** «Patrón de texto» y cada campo de su configuración, p. ej. «Patrón: VLAN · Mínimo de veces: 3». */
export function ConfigValidacion({ tipos, tipo, config }: {
  tipos: TipoValidacion[]
  tipo: string
  config: Record<string, string | number>
}) {
  const t = tipos.find((x) => x.codigo === tipo)
  return (
    <>
      <span className="hint">{t?.nombre ?? tipo}</span>
      {Object.entries(config).map(([k, x]) => (
        <span key={k} className="config">
          {' '}{t?.campos.find((c) => c.nombre === k)?.etiqueta ?? k}: <code>{String(x)}</code>
        </span>
      ))}
    </>
  )
}
