import { CircleCheck, CircleOff, TriangleAlert } from 'lucide-react'
import { estadoPedido, estadoPago } from '../format.js'

// Siempre icono + texto + color: el estado nunca depende solo del color
function Etiqueta({ clase, Icono, texto }) {
  return (
    <span className={`etiqueta ${clase}`}>
      {Icono && <Icono aria-hidden="true" strokeWidth={2.2} />} {texto}
    </span>
  )
}

export function BadgeEstadoPedido({ estado }) {
  const e = estadoPedido(estado)
  return <Etiqueta clase={e.clase} Icono={e.icono} texto={e.texto} />
}

export function BadgeEstadoPago({ estado }) {
  const e = estadoPago(estado)
  return <Etiqueta clase={e.clase} Icono={e.icono} texto={e.texto} />
}

export function BadgeActivo({ activo }) {
  return activo === false
    ? <Etiqueta clase="est-cancelado" Icono={CircleOff} texto="Desactivado" />
    : <Etiqueta clase="est-listo" Icono={CircleCheck} texto="Activo" />
}

export function BadgeStockBajo({ bajo }) {
  if (!bajo) return null
  return <Etiqueta clase="est-pago-fallado" Icono={TriangleAlert} texto="Stock bajo" />
}
