import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, CircleHelp, Search } from 'lucide-react'
import { api } from '../api.js'
import { Cajon } from './ui/Superpuesto.jsx'
import { ErrorBox } from './Spinner.jsx'

/**
 * Asistente VetStock: preguntas guiadas, sin IA. Cada respuesta la calcula el servidor en el
 * momento con los datos y permisos de quien pregunta (ver AsistenteService).
 */
export default function Asistente() {
  const [abierto, setAbierto] = useState(false)
  const { pathname } = useLocation()

  // Al seguir un enlace de una respuesta se cierra el panel
  useEffect(() => { setAbierto(false) }, [pathname])

  return (
    <>
      <button type="button" className="carrito-acceso asistente-boton" aria-haspopup="dialog"
        title="Asistente VetStock" onClick={() => setAbierto(true)}>
        <CircleHelp size={18} aria-hidden="true" />
        <span className="carrito-acceso-texto">Asistente</span>
      </button>
      <Cajon abierto={abierto} titulo="Asistente VetStock" onCerrar={() => setAbierto(false)}>
        {abierto && <PanelAsistente />}
      </Cajon>
    </>
  )
}

function PanelAsistente() {
  const [preguntas, setPreguntas] = useState(null)
  const [respuesta, setRespuesta] = useState(null)
  const [cargando, setCargando] = useState(null) // id de la pregunta en curso
  const [error, setError] = useState(null)
  // Accesibilidad con teclado: al llegar la respuesta el foco pasa a ella, y al volver con
  // «Otras preguntas» regresa a la pregunta elegida (si no, se quedaría fuera del panel).
  const ultima = useRef(null)
  const panel = useRef(null)

  useEffect(() => {
    if (respuesta) panel.current?.querySelector('.asistente-pregunta')?.focus()
    else if (ultima.current) panel.current?.querySelector(`[data-pregunta="${ultima.current}"]`)?.focus()
  }, [respuesta])

  useEffect(() => {
    api.get('/api/asistente/preguntas').then(setPreguntas).catch((err) => setError(err.message))
  }, [])

  async function preguntar(p) {
    if (cargando) return
    ultima.current = p.id
    setCargando(p.id)
    setError(null)
    try {
      setRespuesta(await api.get(`/api/asistente/respuestas/${p.id}`))
    } catch (err) {
      setError(err.message)
    } finally {
      setCargando(null)
    }
  }

  if (respuesta) {
    return (
      <div className="asistente" aria-live="polite" ref={panel}>
        <button type="button" className="enlace-volver asistente-volver" onClick={() => setRespuesta(null)}>
          <ArrowLeft size={16} aria-hidden="true" /> Otras preguntas
        </button>
        <p className="asistente-pregunta" tabIndex={-1}>{respuesta.pregunta}</p>
        <p className="asistente-resumen">{respuesta.resumen}</p>
        {respuesta.elementos.length > 0 && (
          <ul className="asistente-lista">
            {respuesta.elementos.map((e, i) => (
              <li key={i}>
                {e.enlace ? (
                  <Link to={e.enlace} className="asistente-elemento">
                    <span><strong>{e.titulo}</strong><small>{e.detalle}</small></span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                ) : (
                  <div className="asistente-elemento"><span><strong>{e.titulo}</strong><small>{e.detalle}</small></span></div>
                )}
              </li>
            ))}
          </ul>
        )}
        {respuesta.total > respuesta.elementos.length && (
          <p className="texto-suave">Se muestran {respuesta.elementos.length} de {respuesta.total}.</p>
        )}
        {respuesta.verTodo && (
          <Link to={respuesta.verTodo.a} className="enlace-flecha">{respuesta.verTodo.texto} <ArrowRight size={16} aria-hidden="true" /></Link>
        )}
      </div>
    )
  }

  const datos = (preguntas || []).filter((p) => p.tipo === 'DATOS')
  const guias = (preguntas || []).filter((p) => p.tipo === 'GUIA')

  return (
    <div className="asistente" ref={panel}>
      <p className="texto-suave">
        Elige una pregunta. La respuesta se calcula ahora con tus datos y solo incluye lo que tu cuenta puede ver.
      </p>
      <ErrorBox mensaje={error} />
      {!preguntas && !error && <p className="texto-suave">Cargando preguntas…</p>}
      {datos.length > 0 && <GrupoPreguntas titulo="Tus datos" Icono={Search} preguntas={datos} cargando={cargando} onElegir={preguntar} />}
      {guias.length > 0 && <GrupoPreguntas titulo="Cómo funciona" Icono={BookOpen} preguntas={guias} cargando={cargando} onElegir={preguntar} />}
    </div>
  )
}

function GrupoPreguntas({ titulo, Icono, preguntas, cargando, onElegir }) {
  return (
    <section className="asistente-grupo">
      <h3 className="titulo-con-icono"><Icono size={16} aria-hidden="true" /> {titulo}</h3>
      <ul className="asistente-lista">
        {preguntas.map((p) => (
          <li key={p.id}>
            <button type="button" className="asistente-elemento" data-pregunta={p.id}
              onClick={() => onElegir(p)} aria-disabled={Boolean(cargando) || undefined}>
              <span>{p.texto}</span>
              {cargando === p.id ? <small>Consultando…</small> : <ChevronRight size={16} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
