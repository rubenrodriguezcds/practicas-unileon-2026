/**
 * Tests de la sección «Validación» de la ficha del proyecto.
 *
 * Para qué: comprobar lo que ve el director de proyectos: cada validación con su icono de estado, la
 * explicación y, al desplegar, todos los documentos donde aparece y el resumen de la IA; el resumen «N de M cumplen», añadir (con el error
 * de la API si el patrón no vale), editar, borrar con confirmación, validar una y «Validar todo»
 * de una en una con su progreso, siguiendo aunque una falle (p. ej. las de IA, aún no disponibles).
 *
 * El cliente de API se simula (vi.mock). jsdom no implementa showModal()/close() del <dialog>: se
 * simulan con el atributo `open`, como en Proyectos.test.tsx.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError, copyTemplate, createValidation, deleteValidation, listTemplates, listValidations, listValidationTypes,
  runValidation, updateValidation, type Plantilla, type TipoValidacion, type Validacion,
} from '../api/client'
import Validaciones from './Validaciones'

vi.mock('../api/client', async (orig) => ({
  ...(await orig<typeof import('../api/client')>()),
  listValidations: vi.fn(),
  listValidationTypes: vi.fn(),
  listTemplates: vi.fn(),
  copyTemplate: vi.fn(),
  createValidation: vi.fn(),
  updateValidation: vi.fn(),
  deleteValidation: vi.fn(),
  runValidation: vi.fn(),
}))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})

const VLAN: Validacion = {
  id: 1, proyecto_id: 7, nombre: 'Aparecen las VLAN', tipo: 'patron', config: { patron: '\\mVLAN\\s*\\d+' }, orden: 1,
  resultado: {
    estado: 'ok', explicacion: 'Aparece en 2 trozos de 1 documento', resumen: null, ejecutada: '2026-11-27T12:00:00+00:00',
    pruebas: [{ documento_id: 3, documento: 'diseño_red.pdf', paginas: [3], texto: 'VLAN 10: gestión' }],
  },
}
const RUTAS: Validacion = {
  id: 2, proyecto_id: 7, nombre: 'Tabla de rutas', tipo: 'patron', config: { patron: 'tabla de rutas' }, orden: 2,
  resultado: {
    estado: 'falla', explicacion: 'No aparece en ningún documento del proyecto', resumen: null,
    ejecutada: '2026-11-27T12:00:00+00:00', pruebas: [],
  },
}
const IA: Validacion = { id: 3, proyecto_id: 7, nombre: 'Direccionamiento', tipo: 'ia', config: { pregunta: '¿Está el plan de IPs?' }, orden: 3, resultado: null }

/** Catálogo como el de la API: los tipos y sus campos. */
const TIPOS: TipoValidacion[] = [
  { codigo: 'patron', nombre: 'Patrón de texto', descripcion: 'Tiene que aparecer un texto.',
    campos: [{ nombre: 'patron', etiqueta: 'Patrón', tipo: 'texto', ayuda: 'Expresión regular', ejemplo: '\\mVLAN\\s*\\d+', max_longitud: 1000, minimo: null }] },
  { codigo: 'minimo', nombre: 'Mínimo de apariciones', descripcion: 'Al menos N veces.',
    campos: [{ nombre: 'patron', etiqueta: 'Patrón', tipo: 'texto', ayuda: '', ejemplo: '', max_longitud: 1000, minimo: null },
             { nombre: 'minimo', etiqueta: 'Mínimo de veces', tipo: 'entero', ayuda: '', ejemplo: '3', max_longitud: 1000, minimo: 1 }] },
  { codigo: 'ia', nombre: 'Pregunta a la IA', descripcion: 'La IA decide.',
    campos: [{ nombre: 'pregunta', etiqueta: 'Pregunta', tipo: 'texto', ayuda: '', ejemplo: '¿Está?', max_longitud: 1000, minimo: null }] },
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listValidations).mockResolvedValue([VLAN, RUTAS])
  vi.mocked(listValidationTypes).mockResolvedValue(TIPOS)
  vi.mocked(listTemplates).mockResolvedValue([])
})

const fila = async (nombre: string) => (await screen.findByText(nombre)).closest('tr') as HTMLElement

describe('Validaciones', () => {
  it('pinta cada validación con su estado, explicación y prueba, y el resumen', async () => {
    render(<Validaciones proyectoId={7} />)
    const vlan = within(await fila('Aparecen las VLAN'))
    expect(vlan.getByLabelText('Cumple')).toBeInTheDocument()
    expect(vlan.getByText('Patrón de texto')).toBeInTheDocument()
    expect(vlan.getByText('\\mVLAN\\s*\\d+')).toBeInTheDocument()
    expect(vlan.getByText('Aparece en 2 trozos de 1 documento')).toBeInTheDocument()
    expect(vlan.getByText('diseño_red.pdf · pág. 3')).toBeInTheDocument()
    expect(vlan.getByText('VLAN 10: gestión')).toBeInTheDocument()
    expect(within(await fila('Tabla de rutas')).getByLabelText('No cumple')).toBeInTheDocument()
    expect(screen.getByText('1 de 2 cumplen')).toBeInTheDocument()
    expect(listValidations).toHaveBeenCalledWith(7)
  })

  it('sin validaciones lo dice y no deja validar', async () => {
    vi.mocked(listValidations).mockResolvedValue([])
    render(<Validaciones proyectoId={7} />)
    expect(await screen.findByText('Este proyecto todavía no tiene validaciones.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar todo' })).toBeDisabled()
  })

  it('una sin ejecutar sale como «Sin validar» y no cuenta en el resumen', async () => {
    vi.mocked(listValidations).mockResolvedValue([VLAN, IA])
    render(<Validaciones proyectoId={7} />)
    expect(within(await fila('Direccionamiento')).getByLabelText('Sin validar')).toBeInTheDocument()
    expect(within(await fila('Direccionamiento')).getByText('Pregunta a la IA')).toBeInTheDocument()
    expect(screen.getByText('1 de 2 cumplen · 1 sin validar')).toBeInTheDocument()
  })

  it('añade una validación de patrón', async () => {
    vi.mocked(listValidations).mockResolvedValue([])
    vi.mocked(createValidation).mockResolvedValue({ ...RUTAS, resultado: null })
    render(<Validaciones proyectoId={7} />)
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    expect(within(form).getByRole('button', { name: 'Añadir' })).toBeDisabled()
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Tabla de rutas')
    await userEvent.type(within(form).getByLabelText('Patrón'), 'tabla de rutas')
    await userEvent.click(within(form).getByRole('button', { name: 'Añadir' }))
    expect(createValidation).toHaveBeenCalledWith(7, { nombre: 'Tabla de rutas', tipo: 'patron', config: { patron: 'tabla de rutas' } })
    expect(await fila('Tabla de rutas')).toBeInTheDocument()
    expect(within(form).getByLabelText('Nombre')).toHaveValue('')
  })

  it('con tipo IA el campo pasa a ser una pregunta', async () => {
    vi.mocked(createValidation).mockResolvedValue(IA)
    render(<Validaciones proyectoId={7} />)
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    await userEvent.selectOptions(within(form).getByLabelText('Tipo'), 'Pregunta a la IA')
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Direccionamiento')
    await userEvent.type(within(form).getByLabelText('Pregunta'), '¿Está el plan de IPs?')
    await userEvent.click(within(form).getByRole('button', { name: 'Añadir' }))
    expect(createValidation).toHaveBeenCalledWith(7, { nombre: 'Direccionamiento', tipo: 'ia', config: { pregunta: '¿Está el plan de IPs?' } })
  })

  it('muestra el error de la API si el patrón no vale', async () => {
    vi.mocked(createValidation).mockRejectedValue(
      new ApiError(422, 'El patrón no es una expresión regular válida: parentheses () not balanced'))
    render(<Validaciones proyectoId={7} />)
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Roto')
    await userEvent.type(within(form).getByLabelText('Patrón'), 'VLAN (')
    await userEvent.click(within(form).getByRole('button', { name: 'Añadir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('parentheses () not balanced')
  })

  it('valida una sola y actualiza su fila', async () => {
    vi.mocked(runValidation).mockResolvedValue({ ...RUTAS, resultado: { ...VLAN.resultado!, explicacion: 'Aparece en 1 trozo de 1 documento' } })
    render(<Validaciones proyectoId={7} />)
    await userEvent.click(within(await fila('Tabla de rutas')).getByRole('button', { name: 'Validar' }))
    expect(runValidation).toHaveBeenCalledWith(2)
    expect(within(await fila('Tabla de rutas')).getByLabelText('Cumple')).toBeInTheDocument()
    expect(screen.getByText('2 de 2 cumplen')).toBeInTheDocument()
  })

  it('«Validar todo» va de una en una y sigue aunque una falle', async () => {
    vi.mocked(listValidations).mockResolvedValue([VLAN, IA, RUTAS])
    let soltar: (v: Validacion) => void = () => {}
    vi.mocked(runValidation)
      .mockImplementationOnce(() => new Promise((ok) => { soltar = ok }))
      .mockRejectedValueOnce(new ApiError(501, 'Las validaciones con IA todavía no se pueden ejecutar'))
      .mockResolvedValueOnce({ ...RUTAS, resultado: { ...RUTAS.resultado!, explicacion: 'Sigue sin aparecer' } })
    render(<Validaciones proyectoId={7} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Validar todo' }))
    expect(screen.getByRole('status')).toHaveTextContent('Validando 1 de 3…')
    expect(runValidation).toHaveBeenCalledTimes(1)  // la siguiente no empieza hasta que acabe esta
    soltar(VLAN)
    expect(await within(await fila('Direccionamiento')).findByText('Las validaciones con IA todavía no se pueden ejecutar')).toBeInTheDocument()
    expect(within(await fila('Direccionamiento')).getByLabelText('Error')).toBeInTheDocument()
    expect(await screen.findByText('Sigue sin aparecer')).toBeInTheDocument()
    expect(runValidation).toHaveBeenNthCalledWith(3, 2)
    expect(screen.queryByText(/Validando/)).not.toBeInTheDocument()
  })

  it('edita una validación', async () => {
    vi.mocked(updateValidation).mockResolvedValue({ ...RUTAS, config: { patron: '\\mrutas?\\M' }, resultado: null })
    render(<Validaciones proyectoId={7} />)
    await userEvent.click(within(await fila('Tabla de rutas')).getByRole('button', { name: 'Editar' }))
    const form = screen.getByRole('form', { name: 'Editar validación' })
    expect(within(form).getByLabelText('Patrón')).toHaveValue('tabla de rutas')
    await userEvent.clear(within(form).getByLabelText('Patrón'))
    await userEvent.type(within(form).getByLabelText('Patrón'), '\\mrutas?\\M')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar' }))
    expect(updateValidation).toHaveBeenCalledWith(2, { nombre: 'Tabla de rutas', tipo: 'patron', config: { patron: '\\mrutas?\\M' } })
    expect(within(await fila('Tabla de rutas')).getByLabelText('Sin validar')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Nueva validación' })).toBeInTheDocument()
  })

  it('borra con confirmación', async () => {
    vi.mocked(deleteValidation).mockResolvedValue()
    render(<Validaciones proyectoId={7} />)
    await userEvent.click(within(await fila('Tabla de rutas')).getByRole('button', { name: 'Borrar' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar' }))
    expect(deleteValidation).toHaveBeenCalledWith(2)
    expect(screen.queryByText('Tabla de rutas')).not.toBeInTheDocument()
  })

  it('el desplegable enseña todos los documentos donde aparece y el resumen de la IA', async () => {
    const conResumen: Validacion = {
      ...IA,
      resultado: {
        estado: 'ok', explicacion: 'Se define el plan de IPs.', ejecutada: '2026-11-27T12:00:00+00:00',
        resumen: 'El direccionamiento está en el diseño de red (pág. 5) y en el anexo.',
        pruebas: [
          { documento_id: 3, documento: 'diseño_red.pdf', paginas: [5], texto: '10.0.0.0/24 gestión' },
          { documento_id: 4, documento: 'anexo.docx', paginas: [], texto: '10.0.1.0/24 usuarios' },
        ],
      },
    }
    vi.mocked(listValidations).mockResolvedValue([conResumen])
    render(<Validaciones proyectoId={7} />)
    const f = within(await fila('Direccionamiento'))
    expect(f.getByText('Visto en 2 documentos')).toBeInTheDocument()
    expect(f.getByText('El direccionamiento está en el diseño de red (pág. 5) y en el anexo.')).toBeInTheDocument()
    expect(f.getByText('diseño_red.pdf · pág. 5')).toBeInTheDocument()
    expect(f.getByText('anexo.docx')).toBeInTheDocument()
    expect(f.getByText('10.0.1.0/24 usuarios')).toBeInTheDocument()
  })

  it('varios trozos del mismo documento se resumen como «documento · N trozos»', async () => {
    const dos = { ...VLAN.resultado!, pruebas: [VLAN.resultado!.pruebas[0], { ...VLAN.resultado!.pruebas[0], paginas: [4] }] }
    vi.mocked(listValidations).mockResolvedValue([{ ...VLAN, resultado: dos }])
    render(<Validaciones proyectoId={7} />)
    expect(within(await fila('Aparecen las VLAN')).getByText('diseño_red.pdf · 2 trozos')).toBeInTheDocument()
  })

  it('el formulario pinta los campos del tipo elegido, con su id, y manda los números como números', async () => {
    vi.mocked(createValidation).mockResolvedValue({ ...VLAN, id: 9, nombre: 'Al menos 3 VLAN', tipo: 'minimo',
      config: { patron: 'VLAN', minimo: 3 }, resultado: null })
    render(<Validaciones proyectoId={7} />)
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    await userEvent.selectOptions(within(form).getByLabelText('Tipo'), 'Mínimo de apariciones')
    expect(screen.getByText('Al menos N veces.')).toBeInTheDocument()  // la descripción del tipo, bajo el formulario
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Al menos 3 VLAN')
    await userEvent.type(within(form).getByLabelText('Patrón'), 'VLAN')
    const minimo = within(form).getByLabelText('Mínimo de veces')
    expect(minimo).toHaveAttribute('id', 'validacion-minimo')
    expect(minimo).toHaveAttribute('type', 'number')
    await userEvent.type(minimo, '3')
    await userEvent.click(within(form).getByRole('button', { name: 'Añadir' }))
    expect(createValidation).toHaveBeenCalledWith(7, { nombre: 'Al menos 3 VLAN', tipo: 'minimo', config: { patron: 'VLAN', minimo: 3 } })
    expect(within(await fila('Al menos 3 VLAN')).getByText('Mínimo de apariciones')).toBeInTheDocument()
  })

  it('cambiar de tipo vacía los campos y no deja añadir hasta rellenarlos', async () => {
    render(<Validaciones proyectoId={7} />)
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'x')
    await userEvent.type(within(form).getByLabelText('Patrón'), 'VLAN')
    await userEvent.selectOptions(within(form).getByLabelText('Tipo'), 'Mínimo de apariciones')
    expect(within(form).getByLabelText('Patrón')).toHaveValue('')
    expect(within(form).getByRole('button', { name: 'Añadir' })).toBeDisabled()
  })

  it('una validación de un tipo que ya no está en el catálogo se ve con su código', async () => {
    vi.mocked(listValidations).mockResolvedValue([{ ...VLAN, tipo: 'retirado', config: { algo: 'x' } }])
    render(<Validaciones proyectoId={7} />)
    const f = within(await fila('Aparecen las VLAN'))
    expect(f.getByText('retirado')).toBeInTheDocument()
    expect(f.getByText('x')).toBeInTheDocument()
  })

  it('copia las validaciones de una plantilla al proyecto y lo dice', async () => {
    const red: Plantilla = { id: 4, nombre: 'Proyecto de red', descripcion: null, num_validaciones: 2 }
    vi.mocked(listTemplates).mockResolvedValue([red])
    vi.mocked(copyTemplate).mockResolvedValue([VLAN, RUTAS, { ...IA, id: 5 }])
    vi.mocked(listValidations).mockResolvedValue([VLAN])
    render(<Validaciones proyectoId={7} />)
    const copiar = await screen.findByRole('button', { name: 'Copiar' })
    expect(copiar).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Copiar de una plantilla'), 'Proyecto de red (2)')
    await userEvent.click(copiar)
    expect(copyTemplate).toHaveBeenCalledWith(7, 4)
    expect(await screen.findByRole('status')).toHaveTextContent('Se han copiado 2 validaciones de «Proyecto de red».')
    expect(await fila('Direccionamiento')).toBeInTheDocument()
  })

  it('sin plantillas no ofrece copiar', async () => {
    render(<Validaciones proyectoId={7} />)
    await fila('Aparecen las VLAN')
    expect(screen.queryByLabelText('Copiar de una plantilla')).not.toBeInTheDocument()
  })

  it('un usuario normal ve las validaciones y puede validar, pero no añadir, editar, borrar ni copiar', async () => {
    vi.mocked(listTemplates).mockResolvedValue([{ id: 4, nombre: 'Red', descripcion: null, num_validaciones: 1 }])
    render(<Validaciones proyectoId={7} admin={false} />)
    const f = within(await fila('Aparecen las VLAN'))
    expect(f.getByRole('button', { name: 'Validar' })).toBeInTheDocument()
    expect(f.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(f.queryByRole('button', { name: 'Borrar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Validar todo' })).toBeEnabled()
    expect(screen.queryByRole('form', { name: 'Nueva validación' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Copiar de una plantilla')).not.toBeInTheDocument()
    expect(listTemplates).not.toHaveBeenCalled()
  })
})
