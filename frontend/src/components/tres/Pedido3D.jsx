import { useEffect, useMemo, useRef, useState } from 'react'
import { THREE, crearEscena, movimientoReducido, texturaEtiqueta, webglDisponible } from './escena.js'

// Un color por línea del pedido, en orden fijo (paleta categórica validada). Más de 8 líneas: gris.
const COLORES_LINEA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const SIN_COLOR = '#8a98a3'
const MAX_PAQUETES = 12

// Caja de envío (metros): ancho x, alto y, fondo z
const CAJA = { x: 0.62, y: 0.36, z: 0.44, pared: 0.012 }

/**
 * Qué se ve en cada estado. Solo usa datos que la clínica ya ve en su pedido (estado, líneas,
 * fechas de firma y pago): nada de salidas, bultos ni palets, que son logística interna.
 */
function escenaDelEstado(pedido) {
  const e = pedido.estado
  const cerrada = ['PREPARADO', 'EXPEDIDO'].includes(e)
  return {
    productosDentro: e !== 'BORRADOR' && e !== 'CANCELADO',
    // 0 = solapas abiertas, 1 = cerradas
    cierre: cerrada ? 1 : e === 'EN_PREPARACION' ? 0.55 : 0,
    cinta: cerrada,
    firmado: Boolean(pedido.fechaFirma),
    pagado: Boolean(pedido.fechaPago),
    cancelado: e === 'CANCELADO',
    enCamino: e === 'EXPEDIDO',
  }
}

function textoDelEstado(pedido, n) {
  const productos = `${n} ${n === 1 ? 'producto' : 'productos'}`
  switch (pedido.estado) {
    case 'BORRADOR': return `Tu lista tiene ${productos}. Cuando la envíes a firma, entrarán en la caja.`
    case 'PENDIENTE_FIRMA': return `Los ${productos} están en la caja, esperando la firma del veterinario${pedido.fechaPago ? ' (el pago ya está hecho)' : ''}.`
    case 'FIRMADO': return `Pedido firmado. Falta el pago para que el almacén empiece a prepararlo.`
    case 'LISTO_PREPARAR': return `Firmado y pagado. El almacén lo preparará en breve.`
    case 'EN_PREPARACION': return `El almacén está preparando tu caja.`
    case 'PREPARADO': return `Caja cerrada y precintada: lista para salir.`
    case 'EXPEDIDO': return `Tu pedido ya ha salido del almacén.`
    case 'CANCELADO': return `Pedido cancelado: la caja no se enviará.`
    default: return ''
  }
}

/** Sello circular (firma o pago) como textura. */
function texturaSello(texto, color) {
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 128
  const ctx = lienzo.getContext('2d')
  ctx.fillStyle = color
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 4
  ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = '800 24px Manrope, system-ui, sans-serif'
  ctx.fillText(texto, 64, 66)
  const t = new THREE.CanvasTexture(lienzo)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export default function Pedido3D({ pedido }) {
  const contenedor = useRef(null)
  const [seleccion, setSeleccion] = useState(null)
  const disponible = useMemo(() => webglDisponible(), [])
  const lineas = useMemo(() => (Array.isArray(pedido.lineas) ? pedido.lineas : []), [pedido.lineas])
  const estado = escenaDelEstado(pedido)
  const claveEstado = JSON.stringify(estado)

  useEffect(() => {
    if (!disponible || !contenedor.current) return undefined
    const vista = crearEscena(contenedor.current, { camara: [0.95, 1.3, 1.2], objetivo: [0, 0.22, 0], distancia: [0.9, 3.2] })
    const reducido = movimientoReducido()
    const carton = new THREE.MeshStandardMaterial({ color: estado.cancelado ? 0xb9b2a6 : 0xc8a676, roughness: 0.92 })
    const cartonInterior = new THREE.MeshStandardMaterial({ color: estado.cancelado ? 0xa8a196 : 0xb08d5c, roughness: 0.95 })
    const caja = new THREE.Group()
    vista.escena.add(caja)

    const pieza = (an, al, fo, x, y, z, mat = carton) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(an, al, fo), mat)
      m.position.set(x, y, z)
      m.castShadow = true
      m.receiveShadow = true
      caja.add(m)
      return m
    }
    const { x: X, y: Y, z: Z, pared: P } = CAJA
    // Fondo y paredes (abierta por arriba para ver el interior)
    pieza(X, P, Z, 0, P / 2, 0, cartonInterior)
    pieza(P, Y, Z, -X / 2 + P / 2, Y / 2, 0)
    pieza(P, Y, Z, X / 2 - P / 2, Y / 2, 0)
    pieza(X, Y, P, 0, Y / 2, -Z / 2 + P / 2)
    const etiqueta = new THREE.MeshStandardMaterial({
      map: texturaEtiqueta([`Pedido #${pedido.id}`, pedido.clinicaNombre || 'VetStock'], { fondo: '#ffffff', banda: '#0f3a5f', ancho: 320, alto: 180 }),
      roughness: 0.6,
    })
    const frente = new THREE.Mesh(new THREE.BoxGeometry(X, Y, P), [carton, carton, carton, carton, carton, cartonInterior])
    frente.position.set(0, Y / 2, Z / 2 - P / 2)
    frente.castShadow = true
    caja.add(frente)
    const pegatina = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.17), etiqueta)
    pegatina.position.set(-0.1, Y * 0.52, Z / 2 + 0.001)
    caja.add(pegatina)

    // Sellos de firma y pago en el frontal: aparecen cuando de verdad están hechos
    const sellos = []
    if (estado.firmado) sellos.push(texturaSello('FIRMADO', '#1e7a4f'))
    if (estado.pagado) sellos.push(texturaSello('PAGADO', '#0f3a5f'))
    if (estado.cancelado) sellos.splice(0, sellos.length, texturaSello('ANULADO', '#b4372d'))
    sellos.forEach((t, i) => {
      const s = new THREE.Mesh(new THREE.CircleGeometry(0.06, 40), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }))
      s.position.set(0.15 + i * 0.13, Y * 0.52, Z / 2 + 0.002)
      s.rotation.z = (i ? 0.12 : -0.1)
      caja.add(s)
    })

    // Solapas: cada una gira sobre el borde superior de su pared
    const solapas = []
    const solapa = (largo, ancho, x, z, eje, signo) => {
      const bisagra = new THREE.Group()
      bisagra.position.set(x, Y, z)
      const geo = eje === 'x' ? new THREE.BoxGeometry(largo, P * 0.8, ancho) : new THREE.BoxGeometry(ancho, P * 0.8, largo)
      const m = new THREE.Mesh(geo, carton)
      if (eje === 'x') m.position.z = -signo * ancho / 2
      else m.position.x = -signo * ancho / 2
      m.castShadow = true
      bisagra.add(m)
      bisagra.userData = { eje, signo }
      caja.add(bisagra)
      solapas.push(bisagra)
    }
    solapa(X, Z / 2, 0, Z / 2, 'x', 1)   // delantera
    solapa(X, Z / 2, 0, -Z / 2, 'x', -1) // trasera
    solapa(Z, X / 2 * 0.98, X / 2, 0, 'z', 1)   // derecha
    solapa(Z, X / 2 * 0.98, -X / 2, 0, 'z', -1) // izquierda
    const anguloSolapa = (cierre) => (1 - cierre) * (Math.PI * 0.62)
    const aplicarSolapas = (cierre) => solapas.forEach((b, i) => {
      // Las laterales cierran primero y quedan debajo; las de delante y detrás, encima
      const c = i < 2 ? Math.max(0, cierre * 1.25 - 0.25) : Math.min(1, cierre * 1.25)
      const a = anguloSolapa(c) * b.userData.signo
      if (b.userData.eje === 'x') b.rotation.x = a
      else b.rotation.z = -a
      b.position.y = Y + (i < 2 ? 0.006 : 0) * c
    })

    // Cinta de precinto cuando la caja está cerrada
    if (estado.cinta) {
      const cinta = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, Z + 0.02), new THREE.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.4, transparent: true, opacity: 0.85 }))
      cinta.position.set(0, Y + 0.014, 0)
      caja.add(cinta)
    }

    // Lecho de papel de embalar: los paquetes quedan cerca del borde y se ven desde fuera
    const LECHO = Y * 0.5
    if (estado.productosDentro) pieza(X - 2 * P, LECHO, Z - 2 * P, 0, P + LECHO / 2, 0, new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 1 }))
    // Un paquete por línea (tamaño según la cantidad)
    const paquetes = []
    const visibles = lineas.slice(0, MAX_PAQUETES)
    const columnas = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(visibles.length * 1.4))))
    const filas = Math.max(1, Math.ceil(visibles.length / columnas))
    const celdaX = (X - 0.06) / columnas
    const celdaZ = (Z - 0.06) / filas
    visibles.forEach((l, i) => {
      const alto = 0.05 + Math.min(0.17, 0.035 * Math.log2(1 + Number(l.cantidad || 1)))
      const color = COLORES_LINEA[i] || SIN_COLOR
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(celdaX * 0.82, alto, Math.min(celdaZ * 0.82, celdaX * 0.9)),
        new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
      )
      const cx = -X / 2 + 0.03 + celdaX * (i % columnas + 0.5)
      const cz = -Z / 2 + 0.03 + celdaZ * (Math.floor(i / columnas) + 0.5)
      const dentro = new THREE.Vector3(cx, P + LECHO + alto / 2, cz)
      const fuera = new THREE.Vector3(cx * 1.25, Y + 0.32 + (i % 3) * 0.05, cz * 1.2)
      m.position.copy(estado.productosDentro ? (reducido ? dentro : fuera.clone().setY(Y + 0.6)) : fuera)
      m.castShadow = true
      m.userData = { linea: l, color, dentro, fuera, fase: i * 0.7 }
      caja.add(m)
      paquetes.push(m)
    })

    // Animación: los paquetes bajan a la caja y las solapas van a su posición
    let cierre = reducido ? estado.cierre : 0
    aplicarSolapas(cierre)
    let tiempo = 0
    let elegido = null
    const quitar = vista.alAnimar((dt) => {
      tiempo += dt
      paquetes.forEach((p) => {
        const { dentro, fuera, fase } = p.userData
        if (estado.productosDentro) {
          if (!reducido) p.position.lerp(dentro, Math.min(1, dt * 4))
        } else if (!reducido) {
          p.position.y = fuera.y + Math.sin(tiempo * 1.6 + fase) * 0.015 // en la lista, flotando
        }
        p.material.emissive?.setHex(p === elegido ? 0x333333 : 0x000000)
      })
      const objetivo = estado.cierre
      if (Math.abs(cierre - objetivo) > 0.001 && (!estado.productosDentro || tiempo > 0.9)) {
        cierre += (objetivo - cierre) * Math.min(1, dt * 3)
        aplicarSolapas(cierre)
      }
      if (estado.enCamino && !reducido) caja.rotation.y = Math.sin(tiempo * 0.5) * 0.06
    })

    // Pulsar un paquete muestra su producto y cantidad
    const rayo = new THREE.Raycaster()
    const puntero = new THREE.Vector2()
    const lienzo = vista.renderer.domElement
    let inicio = null
    const bajo = (e) => {
      const r = lienzo.getBoundingClientRect()
      puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      rayo.setFromCamera(puntero, vista.camara)
      return rayo.intersectObjects(paquetes, false)[0]?.object || null
    }
    const alPulsar = (e) => { inicio = [e.clientX, e.clientY] }
    const alSoltar = (e) => {
      if (!inicio || Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 5) return
      elegido = bajo(e)
      setSeleccion(elegido ? { ...elegido.userData.linea, color: elegido.userData.color } : null)
    }
    const alMover = (e) => { lienzo.style.cursor = bajo(e) ? 'pointer' : 'grab' }
    lienzo.addEventListener('pointerdown', alPulsar)
    lienzo.addEventListener('pointerup', alSoltar)
    lienzo.addEventListener('pointermove', alMover)

    return () => {
      quitar()
      lienzo.removeEventListener('pointerdown', alPulsar)
      lienzo.removeEventListener('pointerup', alSoltar)
      lienzo.removeEventListener('pointermove', alMover)
      vista.destruir()
    }
    // claveEstado resume el estado visual: solo se reconstruye la escena si cambia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disponible, lineas, claveEstado, pedido.id, pedido.clinicaNombre])

  if (!disponible || lineas.length === 0) return null

  const descripcion = textoDelEstado(pedido, lineas.length)
  const ocultas = lineas.length - MAX_PAQUETES

  return (
    <div className="vista3d vista3d-pedido">
      <div ref={contenedor} className="vista3d-lienzo" role="img" aria-label={`Tu pedido en 3D. ${descripcion}`} />
      <div className="vista3d-texto">
        <p className="vista3d-estado">{descripcion}</p>
        {seleccion ? (
          <p className="vista3d-seleccion" aria-live="polite">
            <span className="vista3d-muestra" style={{ background: seleccion.color }} aria-hidden="true" />
            <strong>{seleccion.nombreProducto}</strong> · {seleccion.cantidad} {Number(seleccion.cantidad) === 1 ? 'unidad' : 'unidades'}
          </p>
        ) : (
          <p className="vista3d-ayuda">{estado.cinta ? 'Gira la caja arrastrando. Los productos están en la lista de abajo.' : 'Gira la caja arrastrando y pulsa un paquete para ver qué producto es.'}</p>
        )}
        {ocultas > 0 && <p className="vista3d-ayuda">Se dibujan las {MAX_PAQUETES} primeras líneas; hay {ocultas} más en la lista.</p>}
      </div>
    </div>
  )
}
