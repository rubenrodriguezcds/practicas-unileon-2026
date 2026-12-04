/**
 * Componente raíz: decide qué pantalla ve el usuario según tenga o no sesión.
 *
 * Para qué: define las rutas (/login → Login, /reset-password → ResetPassword, / → Proyectos,
 * /roles → Roles, /usuarios → Usuarios, /usuarios/:id → UsuarioDetalle) y hace de «guardia»: al
 * cargar la página pregunta a la API (/api/auth/me) si ya hay sesión, y redirige a /login o a /
 * según la respuesta. Las pantallas con sesión van dentro de
 * Layout (menú superior).
 *
 * Por qué existe: la sesión vive en una cookie HttpOnly que el JavaScript no puede leer, así que
 * la única forma de saber si el usuario está dentro es preguntárselo al servidor.
 *
 * Quién lo usa: main.tsx. Usa las páginas de src/pages, components/Layout.tsx y el cliente de
 * src/api/client.ts.
 *
 * Notas: si /me falla por algo distinto de «no hay sesión» (p. ej. 503, bbdd caída) el mensaje
 * se muestra en el login en vez de tragárselo. /roles y /usuarios redirigen a Proyectos si el usuario
 * no es admin; es solo comodidad: la API responde 403 de todos modos.
 * Issue #7: /proyectos → Proyectos y /proyectos/:id → ProyectoDetalle.
 * Asistente IA: /buscador → Buscador (buscador de prueba).
 * Validaciones: /plantillas → Plantillas y /plantillas/:id → PlantillaDetalle, solo para admin.
 * La pantalla de inicio (/) es Proyectos para todos; /usuarios y /roles siguen siendo solo para admin.
 */

import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { me, type User } from './api/client'
import Layout from './components/Layout'
import Buscador from './pages/Buscador'
import PlantillaDetalle from './pages/PlantillaDetalle'
import Plantillas from './pages/Plantillas'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Roles from './pages/Roles'
import Proyectos from './pages/Proyectos'
import ProyectoDetalle from './pages/ProyectoDetalle'
import UsuarioDetalle from './pages/UsuarioDetalle'
import Usuarios from './pages/Usuarios'

/**
 * Componente raíz: guarda la sesión y decide qué pantalla mostrar.
 *
 * - Al montar llama a `me()`; mientras responde no pinta nada (evita parpadeo de /login).
 * - Sin sesión, `/` y `/roles` redirigen a `/login`; con sesión, `/login` y `/reset-password`
 *   redirigen a `/`. Cualquier otra ruta va a `/`.
 * - Si `me()` falla con algo distinto de 401 (p. ej. 503 por la base de datos), el mensaje se pasa a
 *   `Login` como `initialError` para que se muestre al usuario; se limpia al iniciar sesión.
 */
export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    me()
      .then((u) => setUser(u))
      .catch((e) => setError(e instanceof Error ? e.message : 'Error inesperado'))
      .finally(() => setLoading(false))
  }, [])

  /** Vuelve a leer la sesión (p. ej. si el administrador se ha renombrado a sí mismo). */
  function refrescar() {
    me().then((u) => setUser(u)).catch(() => {})
  }

  if (loading) return null

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login onLogin={(u) => { setError(''); setUser(u) }} initialError={error} />} />
      <Route path="/reset-password" element={user ? <Navigate to="/" replace /> : <ResetPassword />} />
      <Route element={user ? <Layout user={user} onLogout={() => setUser(null)} /> : <Navigate to="/login" replace />}>
        {/* La pantalla de inicio es Proyectos, para todos los usuarios. */}
        <Route path="/" element={<Navigate to="/proyectos" replace />} />
        <Route path="/roles" element={user?.es_admin ? <Roles /> : <Navigate to="/proyectos" replace />} />
        <Route path="/usuarios" element={user?.es_admin ? <Usuarios yo={user.username} /> : <Navigate to="/proyectos" replace />} />
        <Route path="/usuarios/:id" element={user?.es_admin ? <UsuarioDetalle yo={user.username} onCambio={refrescar} /> : <Navigate to="/proyectos" replace />} />
        <Route path="/proyectos" element={<Proyectos admin={!!user?.es_admin} />} />
        <Route path="/proyectos/:id" element={<ProyectoDetalle admin={!!user?.es_admin} />} />
        <Route path="/buscador" element={<Buscador />} />
        <Route path="/plantillas" element={user?.es_admin ? <Plantillas /> : <Navigate to="/proyectos" replace />} />
        <Route path="/plantillas/:id" element={user?.es_admin ? <PlantillaDetalle /> : <Navigate to="/proyectos" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
