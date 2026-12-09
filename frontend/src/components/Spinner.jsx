import { Inbox, TriangleAlert } from 'lucide-react'

export function Spinner({ texto = 'Cargando…' }) {
  return (
    <div className="spinner-zona" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true"></span>
      <span className="spinner-texto">{texto}</span>
    </div>
  )
}

export function ErrorBox({ mensaje, onReintentar }) {
  if (!mensaje) return null
  return (
    <div className="caja-error" role="alert">
      <TriangleAlert size={18} aria-hidden="true" className="icono" />
      <div className="caja-error-texto">{mensaje}</div>
      {onReintentar && (
        <button type="button" className="btn btn-secundario btn-mini" onClick={onReintentar}>
          Reintentar
        </button>
      )}
    </div>
  )
}

export function SinDatos({ mensaje = 'No hay datos para mostrar.', children }) {
  return (
    <div className="caja-vacia">
      <Inbox size={28} aria-hidden="true" />
      <p>{mensaje}</p>
      {children}
    </div>
  )
}
