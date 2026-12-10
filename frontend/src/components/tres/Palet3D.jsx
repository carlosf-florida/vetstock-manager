import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { NOMBRE_ESTADO_PEDIDO } from '../../format.js'
import { THREE, crearEscena, crearEuropalet, movimientoReducido, texturaEtiqueta, webglDisponible } from './escena.js'

// Colores por pedido, siempre en este orden (paleta categórica validada para daltonismo).
// A partir del noveno pedido, las cajas van en gris y se distinguen por su etiqueta.
const COLORES_PEDIDO = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const SIN_COLOR = '#8a98a3'

// Caja estándar (los bultos no guardan medidas): 6 por capa sobre el europalet de 1,2 × 0,8 m
const CAJA = { x: 0.38, y: 0.26, z: 0.36 }
const POSICIONES_CAPA = [[-0.4, -0.19], [0, -0.19], [0.4, -0.19], [-0.4, 0.19], [0, 0.19], [0.4, 0.19]]

/** Palet de expedición en 3D: cada bulto es una caja con la etiqueta de su pedido. */
export default function Palet3D({ bultos }) {
  const contenedor = useRef(null)
  const [seleccion, setSeleccion] = useState(null)
  const disponible = useMemo(() => webglDisponible(), [])

  const ordenados = useMemo(() => [...(bultos || [])].sort((a, b) => a.id - b.id), [bultos])
  const coloresPorPedido = useMemo(() => {
    const mapa = new Map()
    ordenados.forEach((b) => { if (!mapa.has(b.pedidoId)) mapa.set(b.pedidoId, COLORES_PEDIDO[mapa.size] || SIN_COLOR) })
    return mapa
  }, [ordenados])

  useEffect(() => {
    if (!disponible || !contenedor.current) return undefined
    const capas = Math.max(1, Math.ceil(ordenados.length / POSICIONES_CAPA.length))
    const vista = crearEscena(contenedor.current, {
      camara: [1.45, 0.85 + capas * 0.2, 1.65],
      objetivo: [0, 0.2 + capas * 0.13, 0],
      distancia: [1.1, 4.5],
    })
    const { grupo: palet, altura } = crearEuropalet()
    vista.escena.add(palet)

    const carton = new THREE.MeshStandardMaterial({ color: 0xc8a676, roughness: 0.92 })
    const geometria = new THREE.BoxGeometry(CAJA.x, CAJA.y, CAJA.z)
    const cajas = []
    const reducido = movimientoReducido()

    ordenados.forEach((b, i) => {
      const capa = Math.floor(i / POSICIONES_CAPA.length)
      const [x, z] = POSICIONES_CAPA[i % POSICIONES_CAPA.length]
      const color = coloresPorPedido.get(b.pedidoId)
      const etiqueta = new THREE.MeshStandardMaterial({
        map: texturaEtiqueta([`#${b.pedidoId}`, b.identificador], { fondo: '#efe3cc', banda: color }),
        roughness: 0.8,
      })
      // Orden de caras de BoxGeometry: +x, -x, +y, -y, +z (frente), -z (detrás)
      const caja = new THREE.Mesh(geometria, [carton, carton, carton, carton, etiqueta, etiqueta])
      const destino = new THREE.Vector3(x, altura + CAJA.y / 2 + capa * (CAJA.y + 0.004), z)
      caja.position.copy(destino)
      if (!reducido) caja.position.y += 1.2 + i * 0.05 // caen una tras otra al abrir la vista
      caja.castShadow = true
      caja.receiveShadow = true
      caja.userData = { bulto: b, destino, retraso: i * 0.06 }
      vista.escena.add(caja)
      cajas.push(caja)
    })

    // Borde de la caja seleccionada
    const borde = new THREE.LineSegments(new THREE.EdgesGeometry(geometria), new THREE.LineBasicMaterial({ color: 0x0f3a5f }))
    borde.visible = false
    vista.escena.add(borde)

    let tiempo = 0
    let seleccionActual = null
    const quitarAnimacion = vista.alAnimar((dt) => {
      tiempo += dt
      cajas.forEach((c) => {
        const { destino, retraso } = c.userData
        if (tiempo < retraso) return
        c.position.y += (destino.y - c.position.y) * Math.min(1, dt * 9)
      })
      const elegida = cajas.find((c) => c.userData.bulto.id === seleccionActual)
      borde.visible = Boolean(elegida)
      if (elegida) borde.position.copy(elegida.position)
    })

    // Clic (sin arrastre) sobre una caja: se selecciona su bulto
    const rayo = new THREE.Raycaster()
    const puntero = new THREE.Vector2()
    let inicio = null
    const lienzo = vista.renderer.domElement
    function cajaBajo(e) {
      const r = lienzo.getBoundingClientRect()
      puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      rayo.setFromCamera(puntero, vista.camara)
      return rayo.intersectObjects(cajas, false)[0]?.object || null
    }
    const alPulsar = (e) => { inicio = [e.clientX, e.clientY] }
    const alSoltar = (e) => {
      if (!inicio || Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 5) return
      const caja = cajaBajo(e)
      seleccionActual = caja ? caja.userData.bulto.id : null
      setSeleccion(caja ? caja.userData.bulto : null)
    }
    const alMover = (e) => { lienzo.style.cursor = cajaBajo(e) ? 'pointer' : 'grab' }
    lienzo.addEventListener('pointerdown', alPulsar)
    lienzo.addEventListener('pointerup', alSoltar)
    lienzo.addEventListener('pointermove', alMover)

    return () => {
      quitarAnimacion()
      lienzo.removeEventListener('pointerdown', alPulsar)
      lienzo.removeEventListener('pointerup', alSoltar)
      lienzo.removeEventListener('pointermove', alMover)
      vista.destruir()
    }
  }, [disponible, ordenados, coloresPorPedido])

  useEffect(() => { setSeleccion(null) }, [bultos])

  if (!disponible) {
    return <p className="texto-suave">Este navegador no puede mostrar la vista 3D. El contenido del palet está en la tabla.</p>
  }

  const pedidos = [...coloresPorPedido.entries()]
  const resumen = `Vista 3D del palet con ${ordenados.length} bultos de ${pedidos.length} pedidos. El detalle está en la tabla inferior.`

  return (
    <div className="vista3d">
      <div ref={contenedor} className="vista3d-lienzo" role="img" aria-label={resumen} />
      <p className="vista3d-ayuda">Arrastra para girar, usa la rueda o pellizca para acercar y pulsa una caja para ver su pedido.</p>
      <ul className="vista3d-leyenda" aria-label="Pedidos del palet">
        {pedidos.map(([pedidoId, color]) => (
          <li key={pedidoId}>
            <span className="vista3d-muestra" style={{ background: color }} aria-hidden="true" />
            <Link to={`/admin/pedidos/${pedidoId}`}>Pedido #{pedidoId}</Link>
            <small className="texto-suave">{ordenados.filter((b) => b.pedidoId === pedidoId).length} bultos</small>
          </li>
        ))}
      </ul>
      {seleccion && (
        <p className="vista3d-seleccion" aria-live="polite">
          <strong>{seleccion.identificador}</strong> · pedido <Link to={`/admin/pedidos/${seleccion.pedidoId}`}>#{seleccion.pedidoId}</Link>
          {seleccion.clinicaNombre && <> · {seleccion.clinicaNombre}</>}
          {seleccion.estadoPedido && <> · {NOMBRE_ESTADO_PEDIDO(seleccion.estadoPedido)}</>}
        </p>
      )}
    </div>
  )
}
