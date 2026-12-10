// Base común de las vistas 3D (three.js): escena, cámara, luces, sombra, controles de ratón/dedo,
// ajuste al tamaño del contenedor y limpieza al desmontar. Lo usan Palet3D y Pedido3D.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export { THREE }

/** ¿Puede este dispositivo dibujar WebGL? Si no, las vistas 3D muestran solo su versión en texto. */
export function webglDisponible() {
  try {
    const lienzo = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (lienzo.getContext('webgl2') || lienzo.getContext('webgl')))
  } catch {
    return false
  }
}

/** true si el usuario pidió reducir el movimiento en su sistema: no se anima nada por sí solo. */
export function movimientoReducido() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Monta una escena dentro de `contenedor` (un div con alto fijado por CSS).
 * Devuelve las piezas y `destruir()`, que hay que llamar al desmontar el componente.
 */
export function crearEscena(contenedor, { camara: posCamara = [2.4, 1.9, 2.6], objetivo = [0, 0.45, 0], distancia = [1.6, 6] } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.touchAction = 'none'
  contenedor.appendChild(renderer.domElement)

  const escena = new THREE.Scene()
  const camara = new THREE.PerspectiveCamera(38, 1, 0.05, 50)
  camara.position.set(...posCamara)

  // Luz de cielo suave + una luz de «ventana» que proyecta sombra
  escena.add(new THREE.HemisphereLight(0xffffff, 0xc9d4dc, 1.15))
  const sol = new THREE.DirectionalLight(0xffffff, 1.7)
  sol.position.set(2.5, 5, 3)
  sol.castShadow = true
  sol.shadow.mapSize.set(1024, 1024)
  Object.assign(sol.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 12 })
  escena.add(sol)

  // Suelo invisible que solo recoge la sombra: el objeto «se apoya» en la página
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.14 }))
  suelo.rotation.x = -Math.PI / 2
  suelo.receiveShadow = true
  escena.add(suelo)

  const controles = new OrbitControls(camara, renderer.domElement)
  controles.target.set(...objetivo)
  controles.enableDamping = true
  controles.enablePan = false
  controles.minDistance = distancia[0]
  controles.maxDistance = distancia[1]
  controles.maxPolarAngle = Math.PI / 2.08 // no se puede mirar por debajo del suelo
  controles.update()

  function ajustar() {
    const ancho = contenedor.clientWidth || 1
    const alto = contenedor.clientHeight || 1
    renderer.setSize(ancho, alto, false)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    camara.aspect = ancho / alto
    camara.updateProjectionMatrix()
  }
  ajustar()
  const observadorTamaño = new ResizeObserver(ajustar)
  observadorTamaño.observe(contenedor)

  // Solo se dibuja mientras la vista está en pantalla (ahorra batería en portátiles y móviles)
  const tareas = new Set()
  const reloj = new THREE.Clock()
  function bucle() {
    const dt = Math.min(reloj.getDelta(), 0.1)
    tareas.forEach((t) => t(dt))
    controles.update()
    renderer.render(escena, camara)
  }
  const observadorVista = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { reloj.getDelta(); renderer.setAnimationLoop(bucle) } else renderer.setAnimationLoop(null)
  })
  observadorVista.observe(contenedor)

  return {
    escena,
    camara,
    renderer,
    controles,
    /** Registra una función que recibe los segundos transcurridos en cada fotograma. */
    alAnimar(fn) { tareas.add(fn); return () => tareas.delete(fn) },
    destruir() {
      renderer.setAnimationLoop(null)
      observadorTamaño.disconnect()
      observadorVista.disconnect()
      controles.dispose()
      escena.traverse((obj) => {
        obj.geometry?.dispose()
        const materiales = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
        materiales.forEach((m) => { m.map?.dispose(); m.dispose() })
      })
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

/** Textura con texto (para etiquetas de cajas). Se dibuja en un canvas 2D y se pega a una cara. */
export function texturaEtiqueta(lineas, { fondo = '#ffffff', color = '#15232d', banda = null, ancho = 256, alto = 160 } = {}) {
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  const ctx = lienzo.getContext('2d')
  ctx.fillStyle = fondo
  ctx.fillRect(0, 0, ancho, alto)
  if (banda) {
    ctx.fillStyle = banda
    ctx.fillRect(0, 0, ancho, alto * 0.22)
  }
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const [principal, ...resto] = Array.isArray(lineas) ? lineas : [lineas]
  ctx.font = `800 ${Math.round(alto * 0.3)}px Manrope, system-ui, sans-serif`
  ctx.fillText(String(principal), ancho / 2, alto * (banda ? 0.52 : 0.42), ancho * 0.9)
  ctx.font = `600 ${Math.round(alto * 0.14)}px Manrope, system-ui, sans-serif`
  resto.forEach((l, i) => ctx.fillText(String(l), ancho / 2, alto * (banda ? 0.76 : 0.7) + i * alto * 0.16, ancho * 0.9))
  const textura = new THREE.CanvasTexture(lienzo)
  textura.colorSpace = THREE.SRGBColorSpace
  textura.anisotropy = 4
  return textura
}

/** Europalet 1200 × 800 mm (en metros): tablas superiores, tacos y patines. Devuelve el grupo y su altura. */
export function crearEuropalet() {
  const grupo = new THREE.Group()
  const madera = new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.85 })
  const maderaOscura = new THREE.MeshStandardMaterial({ color: 0xa9824f, roughness: 0.9 })
  const pieza = (an, al, fo, x, y, z, mat = madera) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(an, al, fo), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    grupo.add(m)
  }
  // Patines inferiores
  for (const z of [-0.33, 0, 0.33]) pieza(1.2, 0.022, 0.1, 0, 0.011, z, maderaOscura)
  // Tacos
  for (const x of [-0.525, 0, 0.525]) for (const z of [-0.33, 0, 0.33]) pieza(0.145, 0.078, 0.1, x, 0.061, z, maderaOscura)
  // Travesaños y tablas superiores
  for (const x of [-0.525, 0, 0.525]) pieza(0.145, 0.022, 0.8, x, 0.111, 0)
  for (const z of [-0.35, -0.175, 0, 0.175, 0.35]) pieza(1.2, 0.022, 0.1, 0, 0.133, z)
  return { grupo, altura: 0.144 }
}
