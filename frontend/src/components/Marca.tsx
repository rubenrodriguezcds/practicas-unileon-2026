/**
 * Marca de la aplicación: el icono (un documento con un ✓, en morado) y el nombre «Gestor documental».
 *
 * Para qué: identidad visual propia. El mismo dibujo es el favicon (public/favicon.svg); aquí va en
 * línea para que herede el tamaño y no dependa de una petición más.
 *
 * Quién lo usa: components/Layout.tsx (arriba a la izquierda del menú, enlaza a Proyectos) y las
 * tarjetas de pages/Login.tsx y pages/ResetPassword.tsx.
 *
 * Notas: el icono es decorativo (aria-hidden); el nombre accesible lo da el texto.
 */

export function IconoMarca({ tamano = 32 }: { tamano?: number }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="marca-fondo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#marca-fondo)" />
      <path d="M10.5 6.5h8L23 11v13.5a1 1 0 0 1-1 1H10.5a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1z" fill="#fff" />
      <path d="M18.5 6.5V10a1 1 0 0 0 1 1H23z" fill="#ddd6fe" />
      <path d="M12.8 17.6l2.6 2.6 4.6-5" fill="none" stroke="#7c3aed" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Icono + nombre. */
export default function Marca() {
  return (
    <span className="marca">
      <IconoMarca />
      <span>Gestor documental</span>
    </span>
  )
}
