import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Comportamiento común de ventanas y paneles: Escape cierra, el foco queda dentro
 * mientras está abierto, la página de detrás no se desplaza y al cerrar el foco
 * vuelve al elemento que lo abrió.
 */
function useSuperpuesto(abierto, onCerrar, caja) {
  useEffect(() => {
    if (!abierto) return undefined
    const anterior = document.activeElement
    const primero = caja.current?.querySelector('[data-autofoco]') || caja.current?.querySelector(ENFOCABLES)
    primero?.focus()
    const tecla = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onCerrar() }
      if (e.key !== 'Tab' || !caja.current) return
      const lista = [...caja.current.querySelectorAll(ENFOCABLES)]
      if (lista.length === 0) return
      const [ini, fin] = [lista[0], lista[lista.length - 1]]
      if (e.shiftKey && document.activeElement === ini) { e.preventDefault(); fin.focus() }
      else if (!e.shiftKey && document.activeElement === fin) { e.preventDefault(); ini.focus() }
    }
    document.addEventListener('keydown', tecla)
    const desbordamiento = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', tecla)
      document.body.style.overflow = desbordamiento
      anterior?.focus?.()
    }
  }, [abierto])
}

export function Modal({ abierto, titulo, onCerrar, children, pie, ancho = false }) {
  const caja = useRef(null)
  const idTitulo = useId()
  useSuperpuesto(abierto, onCerrar, caja)
  if (!abierto) return null
  return createPortal(
    <div className="modal-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar() }}>
      <div ref={caja} className={'modal' + (ancho ? ' modal-ancho' : '')} role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
        <div className="modal-cabecera">
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" className="btn btn-fantasma btn-icono" onClick={onCerrar} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
        {pie && <div className="modal-pie">{pie}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Cajon({ abierto, titulo, onCerrar, children, pie }) {
  const caja = useRef(null)
  const idTitulo = useId()
  useSuperpuesto(abierto, onCerrar, caja)
  if (!abierto) return null
  return createPortal(
    <>
      <div className="cajon-fondo" onClick={onCerrar} aria-hidden="true" />
      <aside ref={caja} className="cajon" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
        <div className="cajon-cabecera">
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" className="btn btn-fantasma btn-icono" onClick={onCerrar} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="cajon-cuerpo">{children}</div>
        {pie && <div className="cajon-pie">{pie}</div>}
      </aside>
    </>,
    document.body,
  )
}

/** Confirmación para acciones que no se pueden deshacer (expedir, desactivar…). */
export function Confirmacion({ abierto, titulo, texto, accion, peligro = false, ocupado = false, onConfirmar, onCerrar }) {
  return (
    <Modal abierto={abierto} titulo={titulo} onCerrar={onCerrar}
      pie={(
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar} disabled={ocupado} {...(peligro ? { 'data-autofoco': true } : {})}>Cancelar</button>
          <button type="button" className={'btn ' + (peligro ? 'btn-peligro' : 'btn-primario')} onClick={onConfirmar} disabled={ocupado} {...(peligro ? {} : { 'data-autofoco': true })}>
            {ocupado ? 'Un momento…' : accion}
          </button>
        </>
      )}>
      <p style={{ margin: 0 }}>{texto}</p>
    </Modal>
  )
}
