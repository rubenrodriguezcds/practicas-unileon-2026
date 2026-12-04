/**
 * Marco común de las pantallas con sesión: menú superior y, debajo, la pantalla de cada ruta.
 *
 * Para qué: la navegación de la aplicación. A la izquierda, las secciones de trabajo («Proyectos» y
 * «Buscador», para todos los usuarios); a la derecha, el desplegable de la cuenta con el nombre
 * del usuario, que reúne la administración («Usuarios» y «Roles», solo para el administrador) y
 * «Cerrar sesión». Las secciones nuevas se añaden con una línea en `ENTRADAS` o en `CUENTA`.
 *
 * Quién lo usa: App.tsx, como ruta padre de todas las pantallas con sesión (su contenido se
 * pinta en el <Outlet />).
 *
 * Notas:
 *  - Esconder entradas a quien no es admin es solo comodidad; quien protege es la API (403).
 *  - El desplegable se cierra con Escape, al pulsar fuera o al elegir una opción. Su botón se
 *    marca como activo en las pantallas que contiene (Usuarios, Roles), igual que las entradas.
 *  - El cierre de sesión primero avisa al servidor y solo si responde bien sale de la pantalla; si
 *    falla, muestra el error y el usuario sigue dentro, para que la pantalla no diga «fuera» mientras
 *    el servidor aún tiene la sesión abierta.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { logout, type User } from '../api/client'
import Marca from './Marca'

/** Secciones de trabajo, a la izquierda. `soloAdmin` las esconde a quien no es administrador. */
const ENTRADAS = [
  { to: '/proyectos', texto: 'Proyectos', soloAdmin: false },
  { to: '/buscador', texto: 'Buscador', soloAdmin: false },
]

/** Administración, en el desplegable de la cuenta (arriba a la derecha). */
const CUENTA = [
  { to: '/usuarios', texto: 'Usuarios', soloAdmin: true },
  { to: '/roles', texto: 'Roles', soloAdmin: true },
  { to: '/plantillas', texto: 'Plantillas', soloAdmin: true },
]

/**
 * Menú superior + pantalla de la ruta actual.
 * @param props.user usuario de la sesión (decide qué entradas se ven).
 * @param props.onLogout se llama solo si `logout()` tuvo éxito (App entonces redirige a /login).
 */
export default function Layout({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [error, setError] = useState('')
  const [abierto, setAbierto] = useState(false)
  const cuenta = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  const visibles = <T extends { soloAdmin: boolean }>(xs: T[]) => xs.filter((e) => !e.soloAdmin || user.es_admin)
  const enCuenta = CUENTA.some((e) => pathname === e.to || pathname.startsWith(`${e.to}/`))

  // Cerrar el desplegable con Escape o al pulsar fuera de él.
  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    const fuera = (e: MouseEvent) => { if (!cuenta.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('keydown', tecla)
    document.addEventListener('mousedown', fuera)
    return () => {
      document.removeEventListener('keydown', tecla)
      document.removeEventListener('mousedown', fuera)
    }
  }, [abierto])

  /** Cierra la sesión en el servidor y, solo si va bien, avisa al padre. */
  async function salir() {
    setAbierto(false)
    try {
      await logout()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado')
      return
    }
    onLogout()
  }

  return (
    <div className="app">
      <nav className="menu" aria-label="Menú principal">
        <Link to="/proyectos" className="enlace-marca" aria-label="Gestor documental, ir a Proyectos"><Marca /></Link>
        <ul>
          {visibles(ENTRADAS).map((e) => (
            <li key={e.to}><NavLink id={`menu${e.to.replace('/', '-')}`} to={e.to}>{e.texto}</NavLink></li>
          ))}
        </ul>
        <div className="cuenta" ref={cuenta}>
          <button
            id="cuenta"
            type="button"
            className={`secundario${enCuenta ? ' active' : ''}`}
            aria-label={`Cuenta de ${user.username}`}
            aria-haspopup="menu"
            aria-expanded={abierto}
            aria-controls="menu-cuenta"
            onClick={() => setAbierto((a) => !a)}
          >
            {user.username} ▾
          </button>
          {abierto && (
            <ul id="menu-cuenta" role="menu" aria-label="Cuenta">
              {visibles(CUENTA).map((e) => (
                <li key={e.to} role="none">
                  <Link id={`cuenta${e.to.replace('/', '-')}`} role="menuitem" to={e.to} onClick={() => setAbierto(false)}>{e.texto}</Link>
                </li>
              ))}
              <li role="none">
                <button id="cuenta-salir" type="button" role="menuitem" className="enlace" onClick={salir}>Cerrar sesión</button>
              </li>
            </ul>
          )}
        </div>
      </nav>
      {error && <p id="menu-error" role="alert" className="error centrado">{error}</p>}
      <Outlet />
    </div>
  )
}
