import { useEffect, useState } from 'react'
import { Building2, Pencil, Power } from 'lucide-react'
import { api } from '../../api.js'
import Tabla from '../../components/Tabla.jsx'
import { ErrorBox, Spinner } from '../../components/Spinner.jsx'
import { Confirmacion, Modal } from '../../components/ui/Superpuesto.jsx'
import { useNotificaciones } from '../../components/Notificaciones.jsx'

// Límites de la tabla clinicas (los comprueba también el servidor)
const MAX = { nombre: 100, direccion: 150, telefono: 20 }

/** Errores de validación del formulario de clínica (alta y edición). */
function validarClinica(form) {
  const errs = {}
  if (!form.nombre.trim()) errs.nombre = 'El nombre de la clínica es obligatorio.'
  else if (form.nombre.trim().length > MAX.nombre) errs.nombre = `Máximo ${MAX.nombre} caracteres.`
  if (form.direccion.trim().length > MAX.direccion) errs.direccion = `Máximo ${MAX.direccion} caracteres.`
  if (form.telefono.trim() && !/^[+0-9 ()-]{6,20}$/.test(form.telefono.trim())) errs.telefono = 'Usa solo números, espacios, +, ( ) y guiones (6 a 20).'
  return errs
}

function FormularioClinica({ onCreada }) {
  const [form, setForm] = useState({ nombre: '', direccion: '', telefono: '' })
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [guardando, setGuardando] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    const errs = validarClinica(form)
    setErrores(errs)
    if (Object.keys(errs).length) return
    setGuardando(true)
    setError(null)
    try {
      await api.post('/api/clinicas', { nombre: form.nombre.trim(), direccion: form.direccion.trim(), telefono: form.telefono.trim() })
      setForm({ nombre: '', direccion: '', telefono: '' })
      onCreada()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} noValidate className="formulario-creacion">
      <h3>Nueva clínica</h3>
      <div className="campo-trio">
        <label className="campo">
          <span>Nombre *</span>
          <input className="input" value={form.nombre} maxLength={MAX.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          {errores.nombre && <small className="error-campo">{errores.nombre}</small>}
        </label>
        <label className="campo">
          <span>Dirección</span>
          <input className="input" value={form.direccion} maxLength={MAX.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
          {errores.direccion && <small className="error-campo">{errores.direccion}</small>}
        </label>
        <label className="campo">
          <span>Teléfono</span>
          <input className="input" type="tel" value={form.telefono} maxLength={MAX.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
          {errores.telefono && <small className="error-campo">{errores.telefono}</small>}
        </label>
      </div>
      <ErrorBox mensaje={error} />
      <button type="submit" className="btn btn-primario" disabled={guardando}>{guardando ? 'Creando…' : 'Crear clínica'}</button>
    </form>
  )
}

function EditarClinica({ clinica, onCerrar, onGuardada }) {
  const [form, setForm] = useState({ nombre: '', direccion: '', telefono: '' })
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!clinica) return
    setForm({ nombre: clinica.nombre || '', direccion: clinica.direccion || '', telefono: clinica.telefono || '' })
    setErrores({})
    setError(null)
  }, [clinica])

  async function guardar(e) {
    e.preventDefault()
    const errs = validarClinica(form)
    setErrores(errs)
    if (Object.keys(errs).length) return
    setGuardando(true)
    setError(null)
    try {
      const guardada = await api.put(`/api/clinicas/${clinica.id}`, {
        nombre: form.nombre.trim(), direccion: form.direccion.trim(), telefono: form.telefono.trim(),
      })
      onGuardada(guardada || clinica)
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  return (
    <Modal abierto={Boolean(clinica)} titulo={`Editar ${clinica?.nombre || ''}`} onCerrar={onCerrar}
      pie={(
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="submit" form="form-clinica" className="btn btn-primario" disabled={guardando} data-autofoco>
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </>
      )}>
      <form id="form-clinica" onSubmit={guardar} noValidate>
        <ErrorBox mensaje={error} />
        <label className="campo">
          <span>Nombre *</span>
          <input className="input" value={form.nombre} maxLength={MAX.nombre} onChange={set('nombre')} />
          {errores.nombre && <small className="error-campo">{errores.nombre}</small>}
        </label>
        <label className="campo">
          <span>Dirección</span>
          <input className="input" value={form.direccion} maxLength={MAX.direccion} onChange={set('direccion')} />
          {errores.direccion && <small className="error-campo">{errores.direccion}</small>}
        </label>
        <label className="campo">
          <span>Teléfono</span>
          <input className="input" type="tel" value={form.telefono} maxLength={MAX.telefono} onChange={set('telefono')} />
          {errores.telefono && <small className="error-campo">{errores.telefono}</small>}
        </label>
        <p className="texto-suave">
          Los pedidos ya creados conservan su clínica. En Odoo se actualiza el mismo contacto la próxima vez
          que se envíe un pedido o se sincronicen los clientes.
        </p>
      </form>
    </Modal>
  )
}

function FormularioCuenta({ tipo, clinicas, onCreada }) {
  const esVeterinario = tipo === 'veterinarios'
  const inicial = { username: '', password: '', nombreCompleto: '', clinicaId: '', numeroColegiado: '', telefono: '' }
  const [form, setForm] = useState(inicial)
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const set = (campo) => (e) => setForm({ ...form, [campo]: e.target.value })

  async function enviar(e) {
    e.preventDefault()
    const errs = {}
    if (!form.username.trim()) errs.username = 'El usuario es obligatorio.'
    if (form.password.length < 6) errs.password = 'La contraseña debe tener al menos 6 caracteres.'
    if (!form.nombreCompleto.trim()) errs.nombreCompleto = 'El nombre completo es obligatorio.'
    if (!form.clinicaId) errs.clinicaId = 'Elige la clínica a la que pertenece.'
    if (esVeterinario && !form.numeroColegiado.trim()) errs.numeroColegiado = 'El número de colegiado es obligatorio.'
    setErrores(errs)
    if (Object.keys(errs).length) return
    setGuardando(true)
    setError(null)
    const cuerpo = {
      username: form.username.trim(),
      password: form.password,
      nombreCompleto: form.nombreCompleto.trim(),
      clinicaId: Number(form.clinicaId),
    }
    if (esVeterinario) {
      cuerpo.numeroColegiado = form.numeroColegiado.trim()
      cuerpo.telefono = form.telefono.trim() || null
    }
    try {
      await api.post(`/api/${tipo}`, cuerpo)
      setForm(inicial)
      onCreada()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} noValidate className="formulario-creacion">
      <h3>{esVeterinario ? 'Nuevo veterinario' : 'Nueva auxiliar'}</h3>
      <div className="campo-trio">
        <label className="campo">
          <span>Usuario *</span>
          <input className="input" value={form.username} onChange={set('username')} />
          {errores.username && <small className="error-campo">{errores.username}</small>}
        </label>
        <label className="campo">
          <span>Contraseña * (mín. 6)</span>
          <input className="input" type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
          {errores.password && <small className="error-campo">{errores.password}</small>}
        </label>
        <label className="campo">
          <span>Nombre completo *</span>
          <input className="input" value={form.nombreCompleto} onChange={set('nombreCompleto')} />
          {errores.nombreCompleto && <small className="error-campo">{errores.nombreCompleto}</small>}
        </label>
      </div>
      <div className="campo-trio">
        <label className="campo">
          <span>Clínica *</span>
          <select className="input" value={form.clinicaId} onChange={set('clinicaId')}>
            <option value="">— Elige una clínica —</option>
            {(clinicas || []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          {errores.clinicaId && <small className="error-campo">{errores.clinicaId}</small>}
        </label>
        {esVeterinario && (
          <>
            <label className="campo">
              <span>Nº de colegiado *</span>
              <input className="input" value={form.numeroColegiado} onChange={set('numeroColegiado')} placeholder="COL-0000" />
              {errores.numeroColegiado && <small className="error-campo">{errores.numeroColegiado}</small>}
            </label>
            <label className="campo">
              <span>Teléfono</span>
              <input className="input" value={form.telefono} onChange={set('telefono')} />
            </label>
          </>
        )}
      </div>
      <ErrorBox mensaje={error} />
      <button type="submit" className="btn btn-primario" disabled={guardando}>
        {guardando ? 'Creando…' : esVeterinario ? 'Crear veterinario' : 'Crear auxiliar'}
      </button>
    </form>
  )
}

export default function AdminClinicas() {
  const [clinicas, setClinicas] = useState(null)
  const [veterinarios, setVeterinarios] = useState(null)
  const [auxiliares, setAuxiliares] = useState(null)
  const [salidas, setSalidas] = useState([])
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [editando, setEditando] = useState(null)
  const [cambiando, setCambiando] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const { notificar } = useNotificaciones()

  async function cambiarActiva() {
    const c = cambiando
    setOcupado(true)
    try {
      await api.patch(`/api/clinicas/${c.id}/activa`, { activa: !c.activa })
      notificar({ texto: c.activa ? `${c.nombre} desactivada: ya no puede crear ni enviar pedidos.` : `${c.nombre} reactivada.` })
      setCambiando(null)
      cargarTodo()
    } catch (err) {
      notificar({ tipo: 'error', texto: err.message })
      setCambiando(null)
    } finally {
      setOcupado(false)
    }
  }

  async function cargarTodo() {
    setCargando(true)
    setError(null)
    try {
      const [c, v, a, s] = await Promise.all([
        api.get('/api/clinicas'),
        api.get('/api/veterinarios'),
        api.get('/api/auxiliares'),
        api.get('/api/destinos'),
      ])
      setSalidas(Array.isArray(s) ? s : [])
      setClinicas(Array.isArray(c) ? c : [])
      setVeterinarios(Array.isArray(v) ? v : [])
      setAuxiliares(Array.isArray(a) ? a : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargarTodo() }, [])

  const nombreClinica = (id) => clinicas?.find((c) => c.id === id)?.nombre || `Clínica #${id}`

  async function cambiarResponsable(clinicaId, e) {
    const veterinarioId = e.target.value
    if (!veterinarioId) return
    try {
      await api.put(`/api/clinicas/${clinicaId}/responsable`, { veterinarioId: Number(veterinarioId) })
      await cargarTodo()
    } catch (err) {
      setError(err.message)
    }
  }

  // Salida habitual: solo afecta a los pedidos que se preparen a partir de ahora
  async function cambiarSalida(clinicaId, e) {
    const destinoId = e.target.value ? Number(e.target.value) : null
    try {
      await api.put(`/api/clinicas/${clinicaId}/salida-habitual`, { destinoId })
      await cargarTodo()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section>
      <h1>Clínicas y cuentas de acceso</h1>
      <p className="texto-suave">
        Gestiona las clínicas cliente, sus veterinarios y auxiliares y la salida de expedición habitual.
        Cambiar la salida habitual no modifica los pedidos ya preparados o expedidos.
      </p>

      <ErrorBox mensaje={error} onReintentar={cargarTodo} />
      {cargando && <Spinner texto="Cargando clínicas y cuentas…" />}

      {!cargando && !error && (
        <>
          <div className="tarjeta">
            <h2>Clínicas</h2>
            <FormularioClinica onCreada={cargarTodo} />
            {clinicas?.length === 0 ? (
              <p className="texto-suave">Todavía no hay clínicas dadas de alta.</p>
            ) : (
              <Tabla
                columns={[
                  { key: 'nombre', label: 'Nombre' },
                  { key: 'direccion', label: 'Dirección' },
                  { key: 'telefono', label: 'Teléfono' },
                  { key: 'responsable', label: 'Veterinario responsable', render: (c) => (
                    <select
                      className="input"
                      value={c.veterinarioResponsableId || ''}
                      onChange={(e) => cambiarResponsable(c.id, e)}
                      aria-label={`Veterinario responsable de ${c.nombre}`}
                    >
                      <option value="">— Sin asignar —</option>
                      {(veterinarios || []).filter((v) => v.clinicaId === c.id).map((v) => (
                        <option key={v.id} value={v.id}>{v.nombreCompleto || v.username}</option>
                      ))}
                    </select>
                  ) },
                  { key: 'salida', label: 'Salida habitual', render: (c) => (
                    <select className="input" value={c.destinoHabitualId || ''} onChange={(e) => cambiarSalida(c.id, e)}
                      aria-label={`Salida habitual de ${c.nombre}`}>
                      <option value="">— Sin salida —</option>
                      {salidas.map((d) => <option key={d.id} value={d.id}>{d.etiqueta}</option>)}
                    </select>
                  ) },
                  { key: 'activa', label: 'Estado', render: (c) => c.activa === false
                    ? <span className="etiqueta est-neutro">Desactivada</span>
                    : <span className="etiqueta est-pago-confirmado">Activa</span> },
                  { key: 'acciones', label: 'Acciones', render: (c) => (
                    <span className="acciones-celda">
                      <button type="button" className="btn btn-mini btn-secundario" onClick={() => setEditando(c)}
                        aria-label={`Editar ${c.nombre}`}>
                        <Pencil size={14} aria-hidden="true" /> Editar
                      </button>
                      <button type="button" className={'btn btn-mini ' + (c.activa ? 'btn-peligro' : 'btn-secundario')}
                        onClick={() => setCambiando(c)} aria-label={`${c.activa ? 'Desactivar' : 'Reactivar'} ${c.nombre}`}>
                        {c.activa
                          ? <><Power size={14} aria-hidden="true" /> Desactivar</>
                          : <><Building2 size={14} aria-hidden="true" /> Reactivar</>}
                      </button>
                    </span>
                  ) },
                ]}
                filas={clinicas || []}
                claveFila={(c) => c.id}
                busquedaCampos={['nombre', 'direccion', 'telefono']}
                placeholderBusqueda="Buscar clínica…"
                textoVacio="No hay clínicas que coincidan."
              />
            )}
          </div>

          <div className="tarjeta">
            <h2>Veterinarios (pueden firmar pedidos)</h2>
            <FormularioCuenta tipo="veterinarios" clinicas={clinicas} onCreada={cargarTodo} />
            <Tabla
              columns={[
                { key: 'nombreCompleto', label: 'Nombre' },
                { key: 'username', label: 'Usuario' },
                { key: 'clinica', label: 'Clínica', render: (v) => v.clinicaNombre || nombreClinica(v.clinicaId) },
                { key: 'numeroColegiado', label: 'Nº colegiado' },
                { key: 'telefono', label: 'Teléfono', soloEscritorio: true },
              ]}
              filas={veterinarios || []}
              claveFila={(v) => v.id}
              busquedaCampos={['nombreCompleto', 'username', 'numeroColegiado', 'clinicaNombre']}
              placeholderBusqueda="Buscar veterinario…"
              textoVacio="No hay veterinarios de alta."
            />
          </div>

          <div className="tarjeta">
            <h2>Auxiliares (preparan pedidos, no firman)</h2>
            <FormularioCuenta tipo="auxiliares" clinicas={clinicas} onCreada={cargarTodo} />
            <Tabla
              columns={[
                { key: 'nombreCompleto', label: 'Nombre' },
                { key: 'username', label: 'Usuario' },
                { key: 'clinica', label: 'Clínica', render: (a) => a.clinicaNombre || nombreClinica(a.clinicaId) },
              ]}
              filas={auxiliares || []}
              claveFila={(a) => a.id}
              busquedaCampos={['nombreCompleto', 'username', 'clinicaNombre']}
              placeholderBusqueda="Buscar auxiliar…"
              textoVacio="No hay auxiliares de alta."
            />
          </div>
        </>
      )}

      <EditarClinica clinica={editando} onCerrar={() => setEditando(null)}
        onGuardada={(c) => { setEditando(null); notificar({ texto: `Datos de ${c.nombre} guardados.` }); cargarTodo() }} />

      <Confirmacion
        abierto={Boolean(cambiando)}
        titulo={cambiando?.activa ? `Desactivar ${cambiando?.nombre}` : `Reactivar ${cambiando?.nombre}`}
        texto={cambiando?.activa
          ? 'No podrá crear pedidos ni enviarlos a firma. Sus cuentas siguen entrando para consultar el historial, y los pedidos ya firmados o pagados se preparan y expiden con normalidad. No se borra nada.'
          : 'Podrá volver a crear pedidos y enviarlos a firma.'}
        accion={cambiando?.activa ? 'Desactivar clínica' : 'Reactivar clínica'}
        peligro={Boolean(cambiando?.activa)}
        ocupado={ocupado}
        onConfirmar={cambiarActiva}
        onCerrar={() => setCambiando(null)}
      />
    </section>
  )
}
