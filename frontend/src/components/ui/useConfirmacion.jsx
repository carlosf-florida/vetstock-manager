import { useCallback, useRef, useState } from 'react'
import { Confirmacion } from './Superpuesto.jsx'

/**
 * Sustituye a window.confirm por el diálogo propio de la aplicación.
 *   const [confirmar, dialogo] = useConfirmacion()
 *   if (!(await confirmar({ titulo, texto, accion, peligro }))) return
 *   ...y se pinta {dialogo} en el componente.
 */
export function useConfirmacion() {
  const [pregunta, setPregunta] = useState(null)
  const resolver = useRef(null)

  const confirmar = useCallback((opciones) => new Promise((resolve) => {
    resolver.current = resolve
    setPregunta(opciones)
  }), [])

  function responder(valor) {
    resolver.current?.(valor)
    resolver.current = null
    setPregunta(null)
  }

  const dialogo = (
    <Confirmacion
      abierto={Boolean(pregunta)}
      titulo={pregunta?.titulo || ''}
      texto={pregunta?.texto || ''}
      accion={pregunta?.accion || 'Confirmar'}
      peligro={Boolean(pregunta?.peligro)}
      onConfirmar={() => responder(true)}
      onCerrar={() => responder(false)}
    />
  )
  return [confirmar, dialogo]
}
