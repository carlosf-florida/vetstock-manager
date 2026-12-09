import { useEffect, useState } from 'react'
import { Check, CircleX, Clock, CreditCard, FilePen, Package, Signature, Truck, Warehouse } from 'lucide-react'
import { api } from '../../api.js'
import { firmaValida } from '../../pedidoEstado.js'

// Plazo de la reserva: se pide una vez al servidor (72 h por defecto)
let plazoPromesa = null
function plazoReserva() {
  if (!plazoPromesa) {
    plazoPromesa = api.get('/api/pedidos/plazo-reserva').then((r) => Number(r?.horas) || 72).catch(() => 72)
  }
  return plazoPromesa
}

/** Reloj que se actualiza cada minuto mientras el componente está en pantalla. */
function useAhora(activo) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!activo) return undefined
    const t = setInterval(() => setAhora(Date.now()), 30000)
    return () => clearInterval(t)
  }, [activo])
  return ahora
}

function textoRestante(ms) {
  const minutos = Math.max(0, Math.floor(ms / 60000))
  const dias = Math.floor(minutos / 1440)
  const horas = Math.floor((minutos % 1440) / 60)
  const mins = minutos % 60
  if (dias > 0) return `${dias} d ${horas} h`
  if (horas > 0) return `${horas} h ${mins} min`
  return `${mins} min`
}

const ETAPAS = ['BORRADOR', 'AUTORIZACION', 'LISTO_PREPARAR', 'PREPARACION', 'EXPEDIDO']
function etapaDe(estado) {
  if (estado === 'BORRADOR') return 0
  if (estado === 'PENDIENTE_FIRMA' || estado === 'FIRMADO') return 1
  if (estado === 'LISTO_PREPARAR') return 2
  if (estado === 'EN_PREPARACION' || estado === 'PREPARADO') return 3
  if (estado === 'EXPEDIDO') return 5
  return 0
}

/**
 * Ciclo de vida del pedido: firma y pago son dos comprobaciones en paralelo que se
 * juntan en «Listo para preparar». Debajo, en lenguaje claro, lo que falta y quién debe
 * hacerlo. Es solo información: las reglas las vuelve a comprobar el servidor.
 */
export default function CicloPedido({ pedido, puedeFirmar, puedePagar, procesando, onEnviarFirma, onFirmar, onPagar }) {
  const estado = pedido.estado
  const cancelado = estado === 'CANCELADO'
  const firmado = firmaValida(pedido)
  const pagado = pedido.autorizacion ? pedido.autorizacion.pagoCompleto : Boolean(pedido.fechaPago)
  const etapa = etapaDe(estado)
  const conReserva = !pagado && pedido.fechaEnvioFirma && (estado === 'PENDIENTE_FIRMA' || estado === 'FIRMADO')

  const [horas, setHoras] = useState(null)
  useEffect(() => { if (conReserva) plazoReserva().then(setHoras) }, [conReserva])
  const ahora = useAhora(conReserva)
  const caduca = conReserva && horas ? new Date(pedido.fechaEnvioFirma).getTime() + horas * 3600000 : null
  const restante = caduca ? caduca - ahora : null

  if (cancelado) {
    return (
      <div className="ciclo ciclo-cancelado" role="status">
        <CircleX aria-hidden="true" />
        <div>
          <strong>Pedido cancelado</strong>
          <p>{pedido.motivoCancelacion || 'Se canceló antes de prepararse.'} El stock reservado se ha liberado.</p>
        </div>
      </div>
    )
  }

  const pasoClase = (i) => (etapa > i ? 'hecho' : etapa === i ? 'actual' : 'pendiente')
  const pendientes = []
  if (estado === 'BORRADOR') {
    pendientes.push({
      clave: 'enviar', Icono: FilePen, texto: 'Enviarlo a firma. Al hacerlo se reserva el stock.',
      accion: onEnviarFirma && { texto: 'Enviar a firma', fn: onEnviarFirma, primaria: true },
    })
  }
  if (etapa >= 1 && etapa <= 2 && !firmado) {
    const motivo = pedido.autorizacion?.motivoFirma
    pendientes.push({
      clave: 'firma', Icono: Signature,
      texto: motivo && !/^falta la firma/i.test(motivo)
        ? `Falta una firma válida de ${pedido.veterinarioNombre || 'el veterinario asignado'}: ${motivo}.`
        : `Falta la firma de ${pedido.veterinarioNombre || 'el veterinario asignado'}.`,
      accion: puedeFirmar && { texto: 'Revisar y firmar', fn: onFirmar, primaria: true },
    })
  }
  if (etapa >= 1 && etapa <= 2 && !pagado) {
    pendientes.push({
      clave: 'pago', Icono: CreditCard,
      texto: 'Falta el pago. Se puede pagar antes o después de la firma.',
      accion: puedePagar && { texto: 'Pagar (entorno de pruebas)', fn: onPagar, primaria: !puedeFirmar },
    })
  }

  return (
    <div className="ciclo">
      <ol className="ciclo-pasos" aria-label="Ciclo del pedido">
        <li className={pasoClase(0)}>
          <span className="ciclo-icono"><FilePen aria-hidden="true" /></span>
          <span className="ciclo-texto">Pedido creado</span>
        </li>
        <li className={'ciclo-paralelo ' + pasoClase(1)}>
          <div className={'ciclo-check' + (firmado ? ' hecho' : '')}>
            <span className="ciclo-icono">{firmado ? <Check aria-hidden="true" /> : <Signature aria-hidden="true" />}</span>
            <span className="ciclo-texto">Firma<small>{firmado ? 'Válida' : 'Pendiente'}</small></span>
          </div>
          <div className={'ciclo-check' + (pagado ? ' hecho' : '')}>
            <span className="ciclo-icono">{pagado ? <Check aria-hidden="true" /> : <CreditCard aria-hidden="true" />}</span>
            <span className="ciclo-texto">Pago<small>{pagado ? 'Confirmado' : 'Pendiente'}</small></span>
          </div>
        </li>
        <li className={pasoClase(2)}>
          <span className="ciclo-icono"><Warehouse aria-hidden="true" /></span>
          <span className="ciclo-texto">Listo para preparar</span>
        </li>
        <li className={pasoClase(3)}>
          <span className="ciclo-icono"><Package aria-hidden="true" /></span>
          <span className="ciclo-texto">{estado === 'PREPARADO' ? 'Preparado' : 'En preparación'}</span>
        </li>
        <li className={pasoClase(4)}>
          <span className="ciclo-icono"><Truck aria-hidden="true" /></span>
          <span className="ciclo-texto">Expedido</span>
        </li>
      </ol>

      {restante != null && (
        <p className={'ciclo-reserva' + (restante < 24 * 3600000 ? ' urgente' : '')} role="status">
          <Clock aria-hidden="true" />
          {restante > 0
            ? <>La reserva de stock caduca en <strong>{textoRestante(restante)}</strong> si no se confirma el pago.</>
            : <>El plazo de {horas} h para pagar ha vencido: el pedido se cancelará en la próxima revisión automática.</>}
        </p>
      )}

      {pendientes.length > 0 ? (
        <div className="ciclo-falta">
          <h3>Qué falta</h3>
          <ul>
            {pendientes.map(({ clave, Icono, texto, accion }) => (
              <li key={clave}>
                <Icono aria-hidden="true" />
                <span>{texto}</span>
                {accion && (
                  <button type="button" className={'btn btn-mini ' + (accion.primaria ? 'btn-primario' : 'btn-secundario')}
                    onClick={accion.fn} disabled={procesando}>
                    {accion.texto}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : etapa === 2 ? (
        <p className="ciclo-nota">Firmado y pagado. La distribuidora lo preparará; no tienes que hacer nada más.</p>
      ) : etapa === 3 ? (
        <p className="ciclo-nota">La distribuidora está preparando el pedido.</p>
      ) : etapa === 5 ? (
        <p className="ciclo-nota">Pedido expedido.</p>
      ) : null}
    </div>
  )
}
