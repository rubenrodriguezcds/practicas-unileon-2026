/**
 * Tests de las plantillas de validaciones: el listado (Plantillas.tsx) y la ficha de una (PlantillaDetalle.tsx).
 *
 * Para qué: comprobar lo que ve el administrador: crear una plantilla (y el 409 si el nombre se
 * repite), borrarla con confirmación, editar su nombre y descripción, y añadir, editar y borrar sus
 * validaciones con el mismo formulario dinámico que las de los proyectos.
 *
 * El cliente de API se simula (vi.mock). jsdom no implementa showModal()/close() del <dialog>: se
 * simulan con el atributo `open`, como en Proyectos.test.tsx.
 */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addTemplateValidation, ApiError, createTemplate, deleteTemplate, deleteTemplateValidation, getTemplate,
  listTemplates, listValidationTypes, updateTemplate, updateTemplateValidation, type PlantillaDetalle as Detalle, type TipoValidacion,
} from '../api/client'
import PlantillaDetalle from './PlantillaDetalle'
import Plantillas from './Plantillas'

vi.mock('../api/client', async (orig) => ({
  ...(await orig<typeof import('../api/client')>()),
  listTemplates: vi.fn(),
  createTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  getTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  addTemplateValidation: vi.fn(),
  updateTemplateValidation: vi.fn(),
  deleteTemplateValidation: vi.fn(),
  listValidationTypes: vi.fn(),
}))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})

const TIPOS: TipoValidacion[] = [
  { codigo: 'patron', nombre: 'Patrón de texto', descripcion: 'Tiene que aparecer un texto.',
    campos: [{ nombre: 'patron', etiqueta: 'Patrón', tipo: 'texto', ayuda: '', ejemplo: '', max_longitud: 1000, minimo: null }] },
]
const RED: Detalle = {
  id: 4, nombre: 'Proyecto de red', descripcion: 'Lo mínimo de un proyecto de red', num_validaciones: 1,
  validaciones: [{ id: 8, plantilla_id: 4, nombre: 'Aparecen las VLAN', tipo: 'patron', config: { patron: 'VLAN' }, orden: 1 }],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listTemplates).mockResolvedValue([RED])
  vi.mocked(getTemplate).mockResolvedValue(RED)
  vi.mocked(listValidationTypes).mockResolvedValue(TIPOS)
})

const enListado = () => render(<MemoryRouter><Plantillas /></MemoryRouter>)
const enFicha = () => render(
  <MemoryRouter initialEntries={['/plantillas/4']}>
    <Routes>
      <Route path="/plantillas/:id" element={<PlantillaDetalle />} />
      <Route path="/plantillas" element={<p>listado</p>} />
    </Routes>
  </MemoryRouter>,
)

describe('Plantillas (listado)', () => {
  it('lista las plantillas con su número de validaciones y enlace a su ficha', async () => {
    enListado()
    const fila = (await screen.findByRole('link', { name: 'Proyecto de red' })).closest('tr') as HTMLElement
    expect(within(fila).getByRole('link', { name: 'Proyecto de red' })).toHaveAttribute('href', '/plantillas/4')
    expect(within(fila).getByText('1')).toBeInTheDocument()
  })

  it('crea una plantilla con sus campos por id', async () => {
    vi.mocked(createTemplate).mockResolvedValue({ id: 5, nombre: 'Web', descripcion: null, num_validaciones: 0 })
    enListado()
    const form = await screen.findByRole('form', { name: 'Nueva plantilla' })
    expect(within(form).getByLabelText('Nombre')).toHaveAttribute('id', 'plantilla-nombre')
    expect(within(form).getByLabelText('Descripción')).toHaveAttribute('id', 'plantilla-descripcion')
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Web')
    await userEvent.click(within(form).getByRole('button', { name: 'Crear plantilla' }))
    expect(createTemplate).toHaveBeenCalledWith({ nombre: 'Web', descripcion: '' })
    expect(listTemplates).toHaveBeenCalledTimes(2)
  })

  it('muestra el 409 de nombre repetido', async () => {
    vi.mocked(createTemplate).mockRejectedValue(new ApiError(409, 'Ya existe una plantilla con ese nombre'))
    enListado()
    const form = await screen.findByRole('form', { name: 'Nueva plantilla' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'proyecto de red')
    await userEvent.click(within(form).getByRole('button', { name: 'Crear plantilla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una plantilla con ese nombre')
  })

  it('borra con confirmación, avisando de que los proyectos conservan lo copiado', async () => {
    vi.mocked(deleteTemplate).mockResolvedValue()
    enListado()
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar' }))
    const aviso = screen.getByRole('dialog')
    expect(aviso).toHaveTextContent('Los proyectos que ya la copiaron conservan sus validaciones.')
    await userEvent.click(within(aviso).getByRole('button', { name: 'Borrar' }))
    expect(deleteTemplate).toHaveBeenCalledWith(4)
  })

  it('sin plantillas lo dice', async () => {
    vi.mocked(listTemplates).mockResolvedValue([])
    enListado()
    expect(await screen.findByText(/Todavía no hay plantillas/)).toBeInTheDocument()
  })
})

describe('PlantillaDetalle (ficha)', () => {
  it('enseña sus validaciones con su tipo y configuración', async () => {
    enFicha()
    expect(await screen.findByRole('heading', { name: 'Proyecto de red' })).toBeInTheDocument()
    const fila = (await screen.findByText('Aparecen las VLAN')).closest('tr') as HTMLElement
    expect(within(fila).getByText('Patrón de texto')).toBeInTheDocument()
    expect(within(fila).getByText('VLAN')).toBeInTheDocument()
  })

  it('edita el nombre y la descripción', async () => {
    vi.mocked(updateTemplate).mockResolvedValue({ ...RED, nombre: 'Red' })
    enFicha()
    const form = await screen.findByRole('form', { name: 'Datos de la plantilla' })
    await userEvent.clear(within(form).getByLabelText('Nombre'))
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Red')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar' }))
    expect(updateTemplate).toHaveBeenCalledWith(4, { nombre: 'Red', descripcion: 'Lo mínimo de un proyecto de red' })
  })

  it('añade una validación con el formulario dinámico y vuelve a pedir la plantilla', async () => {
    vi.mocked(addTemplateValidation).mockResolvedValue({ id: 9, plantilla_id: 4, nombre: 'Rutas', tipo: 'patron', config: { patron: 'ruta' }, orden: 2 })
    enFicha()
    const form = await screen.findByRole('form', { name: 'Nueva validación' })
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Rutas')
    await userEvent.type(within(form).getByLabelText('Patrón'), 'ruta')
    await userEvent.click(within(form).getByRole('button', { name: 'Añadir' }))
    expect(addTemplateValidation).toHaveBeenCalledWith(4, { nombre: 'Rutas', tipo: 'patron', config: { patron: 'ruta' } })
    expect(getTemplate).toHaveBeenCalledTimes(2)
  })

  it('edita y borra una validación de la plantilla', async () => {
    vi.mocked(updateTemplateValidation).mockResolvedValue({ ...RED.validaciones[0], config: { patron: 'VLAN\\s*\\d+' } })
    vi.mocked(deleteTemplateValidation).mockResolvedValue()
    enFicha()
    const fila = (await screen.findByText('Aparecen las VLAN')).closest('tr') as HTMLElement
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }))
    const form = screen.getByRole('form', { name: 'Editar validación' })
    await userEvent.clear(within(form).getByLabelText('Patrón'))
    await userEvent.type(within(form).getByLabelText('Patrón'), 'VLAN\\s*\\d+')
    await userEvent.click(within(form).getByRole('button', { name: 'Guardar' }))
    expect(updateTemplateValidation).toHaveBeenCalledWith(4, 8, { nombre: 'Aparecen las VLAN', tipo: 'patron', config: { patron: 'VLAN\\s*\\d+' } })
    await userEvent.click(within((await screen.findByText('Aparecen las VLAN')).closest('tr') as HTMLElement).getByRole('button', { name: 'Borrar' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar' }))
    expect(deleteTemplateValidation).toHaveBeenCalledWith(4, 8)
  })

  it('si la plantilla no existe muestra el error', async () => {
    vi.mocked(getTemplate).mockRejectedValue(new ApiError(404, 'La plantilla no existe'))
    enFicha()
    expect(await screen.findByRole('alert')).toHaveTextContent('La plantilla no existe')
  })
})
