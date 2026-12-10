import { useEffect, useRef, useState } from 'react'
import { api } from '../../api.js'
import { ErrorBox } from '../Spinner.jsx'
import LineasPedido from './LineasPedido.jsx'
import ImportesPedido from './ImportesPedido.jsx'

const TAM_MAX_IMAGEN = 5 * 1024 * 1024 // 5 MB

/**
 * Firma simple por dibujo o imagen PNG/JPG. Antes de firmar se muestra el
 * contenido exacto que se autoriza. La autorización del firmante se valida en
 * el servidor; el número de colegiado solo identifica al responsable.
 */
export default function FirmaSeccion({ pedido, onFirmado, onRechazado }) {
  const canvasRef = useRef(null)
  const dibujando = useRef(false)
  const ultimo = useRef(null)
  const [hayTrazo, setHayTrazo] = useState(false)
  const [metodo, setMetodo] = useState('DIBUJO')
  const [archivo, setArchivo] = useState(null)
  const [numeroColegiado, setNumeroColegiado] = useState('')
  const [errorArchivo, setErrorArchivo] = useState(null)
  const [confirmado, setConfirmado] = useState(false)
  const [error, setError] = useState(null)
  const [firmando, setFirmando] = useState(false)

  // El lienzo se dimensiona a su tamaño real en pantalla multiplicado por la densidad de
  // píxeles (pantallas retina y móviles): así el trazo sale nítido y no pixelado.
  useEffect(() => {
    if (metodo !== 'DIBUJO') return undefined
    const canvas = canvasRef.current
    if (!canvas) return undefined
    function ajustar() {
      const rect = canvas.getBoundingClientRect()
      const escala = window.devicePixelRatio || 1
      const ancho = Math.round(rect.width * escala)
      const alto = Math.round(rect.height * escala)
      if (canvas.width === ancho && canvas.height === alto) return
      canvas.width = ancho
      canvas.height = alto
      setHayTrazo(false) // cambiar el tamaño borra el lienzo
    }
    ajustar()
    const observador = new ResizeObserver(ajustar)
    observador.observe(canvas)
    return () => observador.disconnect()
  }, [metodo])

  function posicion(evento) {
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((evento.clientX - rect.left) / rect.width) * canvas.width,
      y: ((evento.clientY - rect.top) / rect.height) * canvas.height,
      // Con lápiz la presión cambia el grosor; con ratón o dedo vale 0.5
      grosor: (window.devicePixelRatio || 1) * (1.6 + 2.4 * (evento.pressure || 0.5)),
    }
  }

  function empezarTrazo(e) {
    if (e.button !== undefined && e.button > 0) return
    e.preventDefault()
    canvasRef.current.setPointerCapture?.(e.pointerId)
    dibujando.current = true
    ultimo.current = posicion(e)
    // Un toque sin mover también deja un punto
    const ctx = canvasRef.current.getContext('2d')
    ctx.fillStyle = '#0f3a5f'
    ctx.beginPath()
    ctx.arc(ultimo.current.x, ultimo.current.y, ultimo.current.grosor / 2, 0, Math.PI * 2)
    ctx.fill()
    setHayTrazo(true)
  }

  function trazar(e) {
    if (!dibujando.current) return
    e.preventDefault()
    const ctx = canvasRef.current.getContext('2d')
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0f3a5f'
    // Se recogen también los puntos intermedios que el navegador agrupa en un solo evento
    const eventos = e.nativeEvent.getCoalescedEvents?.() || [e.nativeEvent]
    for (const ev of eventos) {
      const p = posicion(ev)
      const previo = ultimo.current
      // Curva por el punto medio: el trazo sale suave, sin esquinas
      const medio = { x: (previo.x + p.x) / 2, y: (previo.y + p.y) / 2 }
      ctx.lineWidth = (previo.grosor + p.grosor) / 2
      ctx.beginPath()
      ctx.moveTo(previo.medioX ?? previo.x, previo.medioY ?? previo.y)
      ctx.quadraticCurveTo(previo.x, previo.y, medio.x, medio.y)
      ctx.stroke()
      ultimo.current = { ...p, medioX: medio.x, medioY: medio.y }
    }
  }

  function acabarTrazo(e) {
    // La curva por puntos medios deja sin pintar el último tramo: se cierra hasta donde se soltó
    const previo = ultimo.current
    if (dibujando.current && previo && e?.type === 'pointerup') {
      const p = posicion(e.nativeEvent)
      const ctx = canvasRef.current.getContext('2d')
      ctx.lineCap = 'round'
      ctx.strokeStyle = '#0f3a5f'
      ctx.lineWidth = previo.grosor
      ctx.beginPath()
      ctx.moveTo(previo.medioX ?? previo.x, previo.medioY ?? previo.y)
      ctx.quadraticCurveTo(previo.x, previo.y, p.x, p.y)
      ctx.stroke()
    }
    dibujando.current = false
    ultimo.current = null
  }

  function limpiar() {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHayTrazo(false)
  }

  function elegirImagen(e) {
    const f = e.target.files?.[0] || null
    setErrorArchivo(null)
    if (!f) { setArchivo(null); return }
    if (!['image/png', 'image/jpeg'].includes(f.type)) {
      setErrorArchivo('La imagen debe ser PNG o JPG.')
      setArchivo(null)
      return
    }
    if (f.size > TAM_MAX_IMAGEN) {
      setErrorArchivo('La imagen supera el límite de 5 MB.')
      setArchivo(null)
      return
    }
    setArchivo(f)
  }

  function aBase64(blob) {
    return new Promise((resolver, rechazar) => {
      const lector = new FileReader()
      lector.onload = () => resolver(lector.result.split(',')[1])
      lector.onerror = () => rechazar(new Error('No se ha podido leer la imagen.'))
      lector.readAsDataURL(blob)
    })
  }

  async function firmar() {
    setError(null)
    if (!confirmado) {
      setError('Debes marcar la casilla de confirmación de autorización.')
      return
    }

    let imagenBase64 = null
    let nombreArchivo = null
    if (metodo === 'DIBUJO') {
      const canvas = canvasRef.current
      if (!hayTrazo || canvasVacio(canvas)) {
        setError('Dibuja tu firma en el recuadro antes de firmar (o cambia a «Subir imagen»).')
        return
      }
      const blob = await new Promise((resolver) => canvas.toBlob(resolver, 'image/png'))
      if (!blob) {
        setError('No se ha podido preparar la imagen de la firma.')
        return
      }
      imagenBase64 = await aBase64(blob)
    } else {
      if (!archivo) {
        setError('Elige una imagen PNG o JPG de tu firma.')
        return
      }
      imagenBase64 = await aBase64(archivo)
      nombreArchivo = archivo.name
    }

    setFirmando(true)
    try {
      await api.patch(`/api/pedidos/${pedido.id}/firmar`, {
        tipoFirma: metodo,
        imagenBase64,
        nombreArchivo: metodo === 'IMAGEN' ? nombreArchivo : undefined,
        confirmacion: true,
        numeroColegiado: numeroColegiado.trim() || undefined,
      })
      onFirmado?.()
    } catch (err) {
      setError(err.message)
      setFirmando(false)
    }
  }

  function canvasVacio(canvas) {
    const ctx = canvas.getContext('2d')
    const datos = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 3; i < datos.length; i += 4) {
      if (datos[i] !== 0) return false
    }
    return true
  }

  return (
    <div className="tarjeta firma-panel">
      <h3>Firmar el pedido</h3>
      <div className="caja-aviso" role="note">
        Firma electrónica simple: se guarda con tu usuario, la fecha y una copia del contenido del pedido, que ya no se podrá modificar.
      </div>

      <h4>1. Revisa lo que vas a autorizar</h4>
      <p className="texto-suave">
        Tras firmar, los productos y cantidades quedan bloqueados y se guarda una copia exacta de este contenido.
      </p>
      <LineasPedido pedido={pedido} editable={false} />
      <ImportesPedido pedido={pedido} />

      <h4>2. Firma</h4>

      <label className="campo">
        <span>Nº de colegiado del responsable (opcional)</span>
        <input
          className="input"
          value={numeroColegiado}
          maxLength="20"
          onChange={(e) => setNumeroColegiado(e.target.value)}
          placeholder={pedido.numeroColegiadoResponsable || 'Opcional'}
        />
        <small className="texto-suave">Solo identifica al veterinario responsable; no es un PIN ni un método de autenticación.</small>
      </label>

      <div className="campo">
        <span>Método de firma</span>
        <div className="opciones-firma">
          <label className="campo-radio">
            <input type="radio" name={`metodo-${pedido.id}`} checked={metodo === 'DIBUJO'} onChange={() => setMetodo('DIBUJO')} />
            <span>Dibujar con el dedo o el ratón</span>
          </label>
          <label className="campo-radio">
            <input type="radio" name={`metodo-${pedido.id}`} checked={metodo === 'IMAGEN'} onChange={() => setMetodo('IMAGEN')} />
            <span>Subir imagen (PNG/JPG, máx. 5 MB)</span>
          </label>
        </div>
      </div>

      {metodo === 'DIBUJO' ? (
        <div>
          <canvas
            ref={canvasRef}
            className="firma-canvas"
            aria-label="Recuadro para dibujar la firma"
            onPointerDown={empezarTrazo}
            onPointerMove={trazar}
            onPointerUp={acabarTrazo}
            onPointerCancel={acabarTrazo}
          />
          <div className="acciones-fila">
            <button type="button" className="btn btn-secundario btn-mini" onClick={limpiar} disabled={!hayTrazo}>Borrar y repetir</button>
            <span className="texto-suave">{hayTrazo ? 'Firma dibujada. Revisa que se lea bien antes de firmar.' : 'Firma con el ratón, el dedo o un lápiz digital.'}</span>
          </div>
        </div>
      ) : (
        <div>
          <label className="campo">
            <span>Imagen de la firma</span>
            <input
              className="input"
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              onChange={elegirImagen}
            />
          </label>
          {errorArchivo && <p className="error-campo">{errorArchivo}</p>}
          {archivo && <p className="texto-suave">Imagen elegida: {archivo.name}</p>}
        </div>
      )}

      <label className="campo campo-checkbox">
        <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} />
        <span>He revisado productos, cantidades e importes y autorizo este pedido con mi propia firma e identidad *</span>
      </label>

      <ErrorBox mensaje={error} />

      <div className="acciones-fila">
        <button type="button" className="btn btn-primario btn-grande" onClick={firmar} disabled={firmando}>
          {firmando ? 'Firmando…' : pedido.fechaPago ? 'Firmar y autorizar' : 'Firmar y continuar al pago'}
        </button>
      </div>
      {firmando && <p className="texto-suave">Enviando la firma al servidor…</p>}

      <RechazoPedido pedido={pedido} onRechazado={onRechazado} />
    </div>
  )
}

/** El veterinario asignado puede rechazar el pedido en lugar de firmarlo (indicando el motivo). */
function RechazoPedido({ pedido, onRechazado }) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState(null)

  async function rechazar() {
    if (!motivo.trim()) {
      setError('Indica el motivo del rechazo.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      await api.patch(`/api/pedidos/${pedido.id}/rechazar`, { motivo: motivo.trim() })
      onRechazado?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  if (!abierto) {
    return (
      <p className="texto-suave">
        ¿No autorizas este pedido?{' '}
        <button type="button" className="btn btn-mini btn-peligro" onClick={() => setAbierto(true)}>Rechazar pedido</button>
      </p>
    )
  }
  return (
    <div className="caja-aviso">
      <label className="campo">
        <span>Motivo del rechazo *</span>
        <textarea className="input" rows="2" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <p className="texto-suave">
        El pedido se cancelará y se liberará el stock.
        {pedido.fechaPago && ' Como ya está pagado, quedará marcado con «devolución pendiente» para que la distribuidora devuelva el importe (fuera de esta aplicación).'}
      </p>
      <ErrorBox mensaje={error} />
      <div className="acciones-fila">
        <button type="button" className="btn btn-peligro" onClick={rechazar} disabled={enviando}>
          {enviando ? 'Rechazando…' : 'Confirmar rechazo'}
        </button>
        <button type="button" className="btn btn-secundario" onClick={() => setAbierto(false)} disabled={enviando}>Volver</button>
      </div>
    </div>
  )
}
