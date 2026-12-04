/**
 * Cliente de la API: el ÚNICO fichero del frontend que hace peticiones al backend.
 *
 * Para qué: ofrece funciones simples (login, logout, me, resetPassword y las de roles y usuarios) que las pantallas llaman sin saber nada
 * de fetch, URLs ni códigos HTTP. Los errores llegan como ApiError con el mensaje del backend,
 * listo para enseñarlo al usuario.
 *
 * Por qué existe: centralizar la red en un sitio. Si cambia una ruta o el formato de la API, se
 * toca solo aquí.
 *
 * Notas: usa rutas relativas (/api/...), nunca un host. Así funciona igual con la API y el
 * frontend en el mismo contenedor (hoy) que separados detrás de nginx (en el futuro). La cookie
 * de sesión la envía el navegador solo porque frontend y API comparten origen.
 */

/**
 * Error devuelto por la API (respuesta no 2xx).
 * `message` es el `detail` del backend (o "Error inesperado") y se muestra tal cual al usuario;
 * `status` es el código HTTP, para que el código distinga casos como 401.
 */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * Usuario de la sesión. `es_admin` decide si se enseña el menú de administración (la API lo
 * comprueba otra vez en cada petición: esconder el menú no protege nada por sí solo).
 */
export type User = { username: string; es_admin: boolean }

/** Rol tal como lo devuelve la API; `num_usuarios` es cuántos usuarios lo tienen. */
export type Rol = { id: number; nombre: string; descripcion: string | null; num_usuarios: number }

/** Usuario que tiene un rol (GET /api/roles/{id}/usuarios). */
export type UsuarioDeRol = { id: number; username: string; email: string | null }

/**
 * Envuelve `fetch` con cookies de sesión y cabecera JSON (salvo en subidas con FormData).
 * @throws {ApiError} si la respuesta no es 2xx, con el `detail` del cuerpo cuando existe.
 */
async function request(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    // Con FormData el navegador pone el Content-Type con su boundary; fijarlo a mano lo rompería.
    headers: { ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...init?.headers },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new ApiError(res.status, body?.detail ?? 'Error inesperado')
  }
  return res
}

/**
 * Si el captcha está activo (GET /api/captcha/estado). Con ALTCHA_ENABLED=false (tests, desarrollo)
 * Login y Reseteo no pintan el widget. Si la API no responde, se da por activo: es lo seguro.
 */
export async function captchaActivo(): Promise<boolean> {
  try {
    return (await (await request('/api/captcha/estado')).json()).activo !== false
  } catch {
    return true
  }
}

/**
 * Inicia sesión con usuario, contraseña y captcha (POST /api/auth/login).
 * @param altcha payload del captcha resuelto (componente Captcha).
 * @returns el usuario autenticado y si es administrador.
 * @throws {ApiError} p. ej. 401 con "Usuario o contraseña incorrectos" o 400 con el captcha no
 *   válido; la pantalla Login muestra el mensaje.
 */
export async function login(username: string, password: string, altcha: string): Promise<User> {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password, altcha }),
  })
  return res.json()
}

/**
 * Cierra la sesión (POST /api/auth/logout).
 * @throws {ApiError} si falla; Home muestra el mensaje y mantiene la sesión.
 */
export async function logout(): Promise<void> {
  await request('/api/auth/logout', { method: 'POST' })
}

/**
 * Consulta la sesión actual (GET /api/auth/me).
 * @returns el usuario (y si es administrador), o `null` si no hay sesión (401), que es un caso
 *   normal y no un error.
 * @throws {ApiError} para cualquier otro fallo (p. ej. 503); App lo muestra en Login.
 */
export async function me(): Promise<User | null> {
  try {
    return await (await request('/api/auth/me')).json()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

/**
 * Pide una contraseña nueva por correo (POST /api/auth/reset).
 * @returns el mensaje de la API, el mismo exista o no el usuario.
 * @throws {ApiError} 400 captcha no válido, 429 demasiados intentos; ResetPassword muestra el mensaje.
 */
export async function resetPassword(username: string, altcha: string): Promise<{ detail: string }> {
  const res = await request('/api/auth/reset', {
    method: 'POST',
    body: JSON.stringify({ username, altcha }),
  })
  return res.json()
}

// --- Roles (issue #5). Solo para el administrador: la API responde 403 a cualquier otro. ---

/** Todos los roles, por nombre (GET /api/roles). */
export async function listRoles(): Promise<Rol[]> {
  return (await request('/api/roles')).json()
}

/**
 * Crea un rol (POST /api/roles).
 * @throws {ApiError} 409 si el nombre ya existe; Roles muestra el mensaje.
 */
export async function createRole(nombre: string, descripcion: string): Promise<Rol> {
  const res = await request('/api/roles', { method: 'POST', body: JSON.stringify({ nombre, descripcion }) })
  return res.json()
}

/**
 * Renombra o edita un rol (PUT /api/roles/{id}).
 * @throws {ApiError} 404 si ya no existe; 409 si el nombre lo tiene otro rol.
 */
export async function updateRole(id: number, nombre: string, descripcion: string): Promise<Rol> {
  const res = await request(`/api/roles/${id}`, { method: 'PUT', body: JSON.stringify({ nombre, descripcion }) })
  return res.json()
}

/**
 * Borra un rol (DELETE /api/roles/{id}).
 * @throws {ApiError} 409 si algún usuario lo tiene (el mensaje dice cuántos); 404 si ya no existe.
 */
export async function deleteRole(id: number): Promise<void> {
  await request(`/api/roles/${id}`, { method: 'DELETE' })
}

/** Usuarios que tienen el rol (GET /api/roles/{id}/usuarios). */
export async function roleUsers(id: number): Promise<UsuarioDeRol[]> {
  return (await request(`/api/roles/${id}/usuarios`)).json()
}

// --- Usuarios (issue #6). Solo para el administrador: la API responde 403 a cualquier otro. ---

/** Usuario del listado; `num_roles` es cuántos roles tiene. */
export type Usuario = { id: number; username: string; email: string | null; es_admin: boolean; num_roles: number }

/** Detalle de un usuario con sus roles. */
export type UsuarioDetalle = {
  id: number
  username: string
  email: string | null
  es_admin: boolean
  roles: { id: number; nombre: string; descripcion: string | null }[]
}

/** Todos los usuarios, por nombre (GET /api/usuarios). */
export async function listUsers(): Promise<Usuario[]> {
  return (await request('/api/usuarios')).json()
}

/**
 * Detalle de un usuario con sus roles (GET /api/usuarios/{id}).
 * @throws {ApiError} 404 si no existe.
 */
export async function getUser(id: number): Promise<UsuarioDetalle> {
  return (await request(`/api/usuarios/${id}`)).json()
}

/**
 * Crea un usuario; la API le envía por correo una contraseña generada (POST /api/usuarios).
 * @throws {ApiError} 409 nombre repetido; 422 datos no válidos; 502 si el correo no sale (no se crea).
 */
export async function createUser(username: string, email: string, es_admin: boolean): Promise<Usuario> {
  const res = await request('/api/usuarios', { method: 'POST', body: JSON.stringify({ username, email, es_admin }) })
  return res.json()
}

/**
 * Renombra o edita un usuario (PUT /api/usuarios/{id}). Un email vacío lo deja sin email.
 * @throws {ApiError} 404; 409 nombre repetido o quitarse a sí mismo el permiso de administrador.
 */
export async function updateUser(id: number, username: string, email: string, es_admin: boolean): Promise<Usuario> {
  const res = await request(`/api/usuarios/${id}`, { method: 'PUT', body: JSON.stringify({ username, email, es_admin }) })
  return res.json()
}

/**
 * Borra un usuario (DELETE /api/usuarios/{id}).
 * @throws {ApiError} 404; 409 si es uno mismo.
 */
export async function deleteUser(id: number): Promise<void> {
  await request(`/api/usuarios/${id}`, { method: 'DELETE' })
}

/**
 * Borra varios usuarios (POST /api/usuarios/borrar).
 * @returns cuántos se han borrado.
 * @throws {ApiError} 409 si la lista incluye a uno mismo (no se borra ninguno).
 */
export async function deleteUsers(ids: number[]): Promise<{ borrados: number }> {
  const res = await request('/api/usuarios/borrar', { method: 'POST', body: JSON.stringify({ ids }) })
  return res.json()
}

/**
 * Da un rol a un usuario (PUT /api/usuarios/{id}/roles/{rolId}).
 * @throws {ApiError} 404 si el usuario o el rol no existen.
 */
export async function addUserRole(id: number, rolId: number): Promise<void> {
  await request(`/api/usuarios/${id}/roles/${rolId}`, { method: 'PUT' })
}

/** Quita un rol a un usuario (DELETE /api/usuarios/{id}/roles/{rolId}). */
export async function removeUserRole(id: number, rolId: number): Promise<void> {
  await request(`/api/usuarios/${id}/roles/${rolId}`, { method: 'DELETE' })
}

// --- Proyectos y documentos (issue #7). Solo para el administrador: la API responde 403 a cualquier otro. ---

/** Proyecto del listado; `num_documentos` es cuántos documentos tiene adjuntos. */
export type Proyecto = { id: number; nombre: string; tipo: string | null; descripcion: string | null; num_documentos: number }

/**
 * En qué punto está el indexado de un documento para el asistente: `pendiente` (el indexador aún no
 * lo ha cogido), `procesando`, `hecho` (con `fragmentos` trozos) o `error` (con el motivo).
 */
export type Indexado = { estado: 'pendiente' | 'procesando' | 'hecho' | 'error'; error: string | null; fragmentos: number }

/** Documento adjunto a un proyecto; `tamano` en bytes y `visible` si el navegador puede mostrarlo. */
export type Documento = { id: number; nombre: string; tamano: number; visible: boolean; indexado: Indexado }

/** Proyecto con sus documentos (GET /api/proyectos/{id}). */
export type ProyectoDetalle = Omit<Proyecto, 'num_documentos'> & { documentos: Documento[] }

/** Todos los proyectos (GET /api/proyectos). */
export async function listProjects(): Promise<Proyecto[]> {
  return (await request('/api/proyectos')).json()
}

/**
 * Crea un proyecto (POST /api/proyectos). Los textos van tal cual: la API recorta y guarda los vacíos como null.
 * @throws {ApiError} 409 si ya hay un proyecto con ese nombre; la pantalla muestra el mensaje.
 * Con `plantilla_id`, el proyecto nace con una copia de las validaciones de esa plantilla.
 */
export async function createProject(p: { nombre: string; tipo: string; descripcion: string; plantilla_id?: number }): Promise<Proyecto> {
  const res = await request('/api/proyectos', { method: 'POST', body: JSON.stringify(p) })
  return res.json()
}

/**
 * Un proyecto con sus documentos (GET /api/proyectos/{id}).
 * @throws {ApiError} 404 si ya no existe.
 */
export async function getProject(id: number): Promise<ProyectoDetalle> {
  return (await request(`/api/proyectos/${id}`)).json()
}

/**
 * Cambia nombre, tipo y descripción de un proyecto (PUT /api/proyectos/{id}). Los textos van tal cual, como al crear.
 * @throws {ApiError} 409 si otro proyecto ya tiene ese nombre; 404 si ya no existe.
 */
export async function updateProject(id: number, p: { nombre: string; tipo: string; descripcion: string }): Promise<Proyecto> {
  const res = await request(`/api/proyectos/${id}`, { method: 'PUT', body: JSON.stringify(p) })
  return res.json()
}

/**
 * Borra un proyecto y sus documentos (DELETE /api/proyectos/{id}).
 * @throws {ApiError} 404 si ya no existe.
 */
export async function deleteProject(id: number): Promise<void> {
  await request(`/api/proyectos/${id}`, { method: 'DELETE' })
}

/**
 * Sube un documento a un proyecto (POST /api/proyectos/{id}/documentos, multipart con el campo `archivo`).
 * @throws {ApiError} 409 si ya hay uno con ese nombre en el proyecto; 413 si pasa del tamaño máximo.
 */
export async function uploadDocument(proyectoId: number, file: File): Promise<Omit<Documento, 'visible' | 'indexado'>> {
  const body = new FormData()
  body.append('archivo', file)
  const res = await request(`/api/proyectos/${proyectoId}/documentos`, { method: 'POST', body })
  return res.json()
}

/**
 * Borra un documento (DELETE /api/documentos/{id}).
 * @throws {ApiError} 404 si ya no existe.
 */
export async function deleteDocument(id: number): Promise<void> {
  await request(`/api/documentos/${id}`, { method: 'DELETE' })
}

/** URL del documento: con `ver` se abre en el navegador (?ver=1) y sin él se descarga. */
export function documentUrl(id: number, ver: boolean): string {
  return `/api/documentos/${id}${ver ? '?ver=1' : ''}`
}

// --- Buscador del asistente (fase 1: buscador de prueba) ---

/** Un trozo encontrado. Las puntuaciones son null si el trozo no salió en ese ranking. */
export type ResultadoBusqueda = {
  documento_id: number
  documento: string
  proyecto_id: number
  proyecto: string
  titulos: string[]
  paginas: number[]
  texto: string
  puntuacion_vector: number | null
  puntuacion_texto: number | null
  puntuacion: number
}

/**
 * Trozos de documentos más parecidos a la pregunta (GET /api/busqueda), de todos los proyectos o de uno.
 * @throws {ApiError} 503 si Ollama no responde, 502 si responde con error; la pantalla muestra el mensaje.
 */
export async function searchFragments(q: string, proyectoId: number | null): Promise<ResultadoBusqueda[]> {
  const params = new URLSearchParams({ q })
  if (proyectoId !== null) params.set('proyecto_id', String(proyectoId))
  return (await request(`/api/busqueda?${params}`)).json()
}

/**
 * Resumen con IA de una búsqueda: `resumen` cita [1]…[fuentes], que son los primeros resultados
 * de searchFragments con la misma pregunta. `resumen` es null si no hay resultados.
 * `encontrado` es false si el modelo dice que la respuesta no está en los documentos.
 */
export type ResumenBusqueda = { resumen: string | null; fuentes: number; encontrado: boolean }

/**
 * Resumen con IA de los trozos encontrados (GET /api/busqueda/resumen). Tarda segundos (lo escribe el
 * modelo), por eso va aparte de searchFragments.
 * @throws {ApiError} 503 si Ollama no responde, 502 si responde con error.
 */
export async function summarizeSearch(q: string, proyectoId: number | null): Promise<ResumenBusqueda> {
  const params = new URLSearchParams({ q })
  if (proyectoId !== null) params.set('proyecto_id', String(proyectoId))
  return (await request(`/api/busqueda/resumen?${params}`)).json()
}

// --- Validaciones de contenido por proyecto ---

/** Trozo que demuestra lo que pide una validación. */
export type PruebaValidacion = { documento_id: number; documento: string; paginas: number[]; texto: string }

/**
 * Último resultado de una validación. `pruebas`: un patrón, el primer trozo de cada documento donde
 * aparece; la IA, los trozos que cita. `resumen`: solo en las de IA que se cumplen.
 */
export type ResultadoValidacion = {
  estado: 'ok' | 'falla' | 'error'
  explicacion: string | null
  resumen: string | null
  ejecutada: string
  pruebas: PruebaValidacion[]
}

/**
 * Una validación con su último resultado (null = sin validar). `tipo` es el código de un tipo del
 * catálogo (listValidationTypes) y `config` los valores de sus campos, p. ej. { patron: 'VLAN' }.
 */
export type Validacion = {
  id: number
  proyecto_id: number
  nombre: string
  tipo: string
  config: Record<string, string | number>
  orden: number
  resultado: ResultadoValidacion | null
}

export type ValidacionIn = { nombre: string; tipo: string; config: Record<string, string | number> }

/** Un dato que pide un tipo de validación (la pantalla monta un campo de formulario por cada uno). */
export type CampoValidacion = {
  nombre: string
  etiqueta: string
  tipo: 'texto' | 'entero'
  ayuda: string
  ejemplo: string
  max_longitud: number
  minimo: number | null
}

/** Un tipo de validación del catálogo de la API (patrón, mínimo de apariciones, pregunta a la IA…). */
export type TipoValidacion = { codigo: string; nombre: string; descripcion: string; campos: CampoValidacion[] }

/** Tipos de validación disponibles y sus campos (GET /api/tipos-validacion). */
export async function listValidationTypes(): Promise<TipoValidacion[]> {
  return (await request('/api/tipos-validacion')).json()
}

/** Validaciones de un proyecto, en orden (GET /api/proyectos/{id}/validaciones). */
export async function listValidations(proyectoId: number): Promise<Validacion[]> {
  return (await request(`/api/proyectos/${proyectoId}/validaciones`)).json()
}

/**
 * Añade una validación al proyecto (POST /api/proyectos/{id}/validaciones).
 * @throws {ApiError} 422 si el patrón no es una expresión regular válida; la pantalla muestra el mensaje.
 */
export async function createValidation(proyectoId: number, v: ValidacionIn): Promise<Validacion> {
  return (await request(`/api/proyectos/${proyectoId}/validaciones`, { method: 'POST', body: JSON.stringify(v) })).json()
}

/** Cambia una validación (PUT /api/validaciones/{id}); su resultado anterior se borra. */
export async function updateValidation(id: number, v: ValidacionIn): Promise<Validacion> {
  return (await request(`/api/validaciones/${id}`, { method: 'PUT', body: JSON.stringify(v) })).json()
}

/** Borra una validación (DELETE /api/validaciones/{id}). */
export async function deleteValidation(id: number): Promise<void> {
  await request(`/api/validaciones/${id}`, { method: 'DELETE' })
}

/**
 * Ejecuta una validación y devuelve su resultado nuevo (POST /api/validaciones/{id}/ejecutar).
 * Las de IA tardan ~1 min. Si Ollama falla, el resultado vuelve con estado «error» y el motivo.
 */
export async function runValidation(id: number): Promise<Validacion> {
  return (await request(`/api/validaciones/${id}/ejecutar`, { method: 'POST' })).json()
}

// --- Plantillas de validaciones ---

/** Una plantilla de validaciones (p. ej. «Proyecto de red»), con cuántas validaciones tiene. */
export type Plantilla = { id: number; nombre: string; descripcion: string | null; num_validaciones: number }

/** Una validación de una plantilla: como las de los proyectos, pero sin resultado (no se ejecuta). */
export type ValidacionPlantilla = { id: number; plantilla_id: number; nombre: string; tipo: string; config: Record<string, string | number>; orden: number }

export type PlantillaDetalle = Plantilla & { validaciones: ValidacionPlantilla[] }

/** Todas las plantillas, por nombre (GET /api/plantillas). */
export async function listTemplates(): Promise<Plantilla[]> {
  return (await request('/api/plantillas')).json()
}

/** Crea una plantilla vacía (POST /api/plantillas). @throws {ApiError} 409 si el nombre ya existe. */
export async function createTemplate(p: { nombre: string; descripcion: string }): Promise<Plantilla> {
  return (await request('/api/plantillas', { method: 'POST', body: JSON.stringify(p) })).json()
}

/** Plantilla con sus validaciones (GET /api/plantillas/{id}). */
export async function getTemplate(id: number): Promise<PlantillaDetalle> {
  return (await request(`/api/plantillas/${id}`)).json()
}

/** Cambia nombre y descripción (PUT /api/plantillas/{id}). @throws {ApiError} 409 si el nombre ya existe. */
export async function updateTemplate(id: number, p: { nombre: string; descripcion: string }): Promise<Plantilla> {
  return (await request(`/api/plantillas/${id}`, { method: 'PUT', body: JSON.stringify(p) })).json()
}

/** Borra la plantilla (las validaciones ya copiadas a proyectos se quedan). */
export async function deleteTemplate(id: number): Promise<void> {
  await request(`/api/plantillas/${id}`, { method: 'DELETE' })
}

/** Añade una validación a la plantilla. @throws {ApiError} 422 si la configuración no vale. */
export async function addTemplateValidation(id: number, v: ValidacionIn): Promise<ValidacionPlantilla> {
  return (await request(`/api/plantillas/${id}/validaciones`, { method: 'POST', body: JSON.stringify(v) })).json()
}

export async function updateTemplateValidation(id: number, vid: number, v: ValidacionIn): Promise<ValidacionPlantilla> {
  return (await request(`/api/plantillas/${id}/validaciones/${vid}`, { method: 'PUT', body: JSON.stringify(v) })).json()
}

export async function deleteTemplateValidation(id: number, vid: number): Promise<void> {
  await request(`/api/plantillas/${id}/validaciones/${vid}`, { method: 'DELETE' })
}

/**
 * Copia las validaciones de una plantilla al final de las del proyecto y devuelve todas
 * (POST /api/proyectos/{id}/validaciones/desde-plantilla). Son copias: no cambian si cambia la plantilla.
 */
export async function copyTemplate(proyectoId: number, plantillaId: number): Promise<Validacion[]> {
  return (await request(`/api/proyectos/${proyectoId}/validaciones/desde-plantilla`,
    { method: 'POST', body: JSON.stringify({ plantilla_id: plantillaId }) })).json()
}
