import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Pencil, Search, UserCheck, UserX } from 'lucide-react'
import { api } from '../../api.js'
import { ErrorBox, SinDatos } from '../../components/Spinner.jsx'
import { EsqueletoTabla } from '../../components/ui/Esqueleto.jsx'
import { Confirmacion, Modal } from '../../components/ui/Superpuesto.jsx'
import { useNotificaciones } from '../../components/Notificaciones.jsx'
import { useAuth } from '../../auth.jsx'

const ROLES = { ADMIN: 'Administración', VETERINARIO: 'Veterinario', AUXILIAR: 'Auxiliar' }

const sinAcentos = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Cuentas de usuario. Nunca se borran: se desactivan (activo = false) y se pueden reactivar.
 * El servidor impide desactivar la última cuenta de administración, la propia, al veterinario
 * responsable de una clínica y a quien tiene pedidos pendientes de su firma; aquí se avisa antes,
 * pero la decisión final es siempre la del servidor.
 */
export default function AdminUsuarios() {
  const { usuario: yo } = useAuth()
  const { notificar } = useNotificaciones()
  const [usuarios, setUsuarios] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [rol, setRol] = useState('')
  const [verInactivos, setVerInactivos] = useState(true)
  const [editando, setEditando] = useState(null)
  const [cambiando, setCambiando] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const textoBusqueda = useDeferredValue(busqueda)

  async function cargar() {
    setCargando(true)
    setError(null)
    try {
      setUsuarios(await api.get('/api/usuarios'))
    } catch (err) {
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargar() }, [])

  const visibles = useMemo(() => {
    const q = sinAcentos(textoBusqueda.trim())
    return (usuarios || []).filter((u) =>
      (!rol || u.rol === rol)
      && (verInactivos || u.activo)
      && (!q || sinAcentos(`${u.nombreCompleto} ${u.username} ${u.clinicaNombre || ''} ${u.email || ''}`).includes(q)))
  }, [usuarios, rol, verInactivos, textoBusqueda])

  async function cambiarActivo() {
    const u = cambiando
    setOcupado(true)
    try {
      await api.patch(`/api/usuarios/${u.id}/activo`, { activo: !u.activo })
      notificar({ texto: u.activo ? `Cuenta de ${u.nombreCompleto} desactivada. Ya no puede entrar.` : `Cuenta de ${u.nombreCompleto} reactivada.` })
      setCambiando(null)
      cargar()
    } catch (err) {
      notificar({ tipo: 'error', texto: err.message })
      setCambiando(null)
    } finally {
      setOcupado(false)
    }
  }

  const activos = (usuarios || []).filter((u) => u.activo).length

  return (
    <section>
      <h1>Usuarios</h1>
      <p className="texto-suave">
        Cuentas de administración y de las clínicas. Una cuenta no se borra nunca: se desactiva, deja de poder
        entrar y conserva su historial de pedidos y firmas.
      </p>
      <ErrorBox mensaje={error} onReintentar={cargar} />

      <div className="filtros-fila">
        <label className="campo-busqueda">
          <Search size={16} aria-hidden="true" />
          <input className="input" type="search" placeholder="Busca por nombre, usuario, clínica o email" value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar usuarios" />
        </label>
        <select className="input" value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Filtrar por rol">
          <option value="">Todos los roles</option>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="casilla">
          <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} /> Mostrar desactivadas
        </label>
      </div>

      {cargando ? <EsqueletoTabla filas={6} /> : !usuarios ? null : (
        <>
          <p className="texto-suave">{activos} activas de {usuarios.length} cuentas · mostrando {visibles.length}</p>
          {visibles.length === 0 ? <SinDatos mensaje="Ninguna cuenta coincide con la búsqueda." /> : (
            <div className="tabla-scroll">
              <table className="tabla">
                <thead>
                  <tr><th>Persona</th><th>Rol</th><th>Clínica</th><th>Contacto</th><th>Estado</th><th><span className="solo-lector">Acciones</span></th></tr>
                </thead>
                <tbody>
                  {visibles.map((u) => (
                    <tr key={u.id} className={u.activo ? undefined : 'fila-inactiva'}>
                      <td>
                        <strong>{u.nombreCompleto}</strong>
                        <small className="texto-suave bloque">{u.username}{u.id === yo?.id ? ' · tu cuenta' : ''}</small>
                      </td>
                      <td>
                        {ROLES[u.rol] || u.rol}
                        {u.responsableDeClinica && <small className="texto-suave bloque">Responsable de la clínica</small>}
                        {u.numeroColegiado && <small className="texto-suave bloque">Nº col. {u.numeroColegiado}</small>}
                      </td>
                      <td>{u.clinicaNombre || '—'}</td>
                      <td>
                        {u.email || u.telefono ? <>{u.email}{u.telefono && <small className="texto-suave bloque">{u.telefono}</small>}</> : '—'}
                      </td>
                      <td>
                        <span className={'etiqueta ' + (u.activo ? 'est-pago-confirmado' : 'est-neutro')}>{u.activo ? 'Activa' : 'Desactivada'}</span>
                        {u.pedidosPorFirmar > 0 && <small className="texto-suave bloque">{u.pedidosPorFirmar} por firmar</small>}
                      </td>
                      <td className="acciones-celda">
                        <button type="button" className="btn btn-mini btn-secundario" onClick={() => setEditando(u)}>
                          <Pencil size={14} aria-hidden="true" /> Editar
                        </button>
                        <button type="button" className={'btn btn-mini ' + (u.activo ? 'btn-peligro' : 'btn-secundario')}
                          onClick={() => setCambiando(u)} disabled={u.id === yo?.id && u.activo}
                          title={u.id === yo?.id && u.activo ? 'No puedes desactivar tu propia cuenta' : undefined}>
                          {u.activo ? <><UserX size={14} aria-hidden="true" /> Desactivar</> : <><UserCheck size={14} aria-hidden="true" /> Reactivar</>}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <EditarUsuario usuario={editando} onCerrar={() => setEditando(null)}
        onGuardado={(u) => { setEditando(null); notificar({ texto: `Datos de ${u.nombreCompleto} guardados.` }); cargar() }} />

      <Confirmacion
        abierto={Boolean(cambiando)}
        titulo={cambiando?.activo ? `Desactivar la cuenta de ${cambiando?.nombreCompleto}` : `Reactivar la cuenta de ${cambiando?.nombreCompleto}`}
        texto={cambiando?.activo
          ? 'No podrá iniciar sesión y, si ahora tiene la sesión abierta, se cerrará en su próxima acción. Sus pedidos y firmas se conservan. Puedes reactivarla cuando quieras.'
          : 'Podrá volver a iniciar sesión con su usuario y contraseña de siempre.'}
        accion={cambiando?.activo ? 'Desactivar cuenta' : 'Reactivar cuenta'}
        peligro={Boolean(cambiando?.activo)}
        ocupado={ocupado}
        onConfirmar={cambiarActivo}
        onCerrar={() => setCambiando(null)}
      />
    </section>
  )
}

function EditarUsuario({ usuario, onCerrar, onGuardado }) {
  const [form, setForm] = useState({ nombreCompleto: '', telefono: '', email: '' })
  const [errores, setErrores] = useState({})
  const [error, setError] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const esVeterinario = usuario?.rol === 'VETERINARIO'

  useEffect(() => {
    if (!usuario) return
    setForm({ nombreCompleto: usuario.nombreCompleto || '', telefono: usuario.telefono || '', email: usuario.email || '' })
    setErrores({})
    setError(null)
  }, [usuario])

  async function guardar(e) {
    e.preventDefault()
    const errs = {}
    if (!form.nombreCompleto.trim()) errs.nombreCompleto = 'Escribe el nombre completo.'
    else if (form.nombreCompleto.trim().length > 100) errs.nombreCompleto = 'Máximo 100 caracteres.'
    if (esVeterinario && form.telefono.trim() && !/^[+0-9 ()-]{6,20}$/.test(form.telefono.trim())) errs.telefono = 'Usa solo números, espacios, +, ( ) y guiones (6 a 20).'
    if (esVeterinario && form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Escribe un email válido.'
    setErrores(errs)
    if (Object.keys(errs).length) return
    setGuardando(true)
    setError(null)
    try {
      const guardado = await api.put(`/api/usuarios/${usuario.id}`, {
        nombreCompleto: form.nombreCompleto.trim(),
        telefono: esVeterinario ? form.telefono.trim() : null,
        email: esVeterinario ? form.email.trim() || null : null,
      })
      onGuardado(guardado || usuario)
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal abierto={Boolean(usuario)} titulo={`Editar ${usuario?.nombreCompleto || ''}`} onCerrar={onCerrar}
      pie={(
        <>
          <button type="button" className="btn btn-secundario" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="submit" form="form-usuario" className="btn btn-primario" disabled={guardando} data-autofoco>
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </>
      )}>
      <form id="form-usuario" onSubmit={guardar} noValidate>
        <ErrorBox mensaje={error} />
        <label className="campo">
          <span>Nombre completo *</span>
          <input className="input" value={form.nombreCompleto} maxLength={100}
            onChange={(e) => setForm({ ...form, nombreCompleto: e.target.value })} />
          {errores.nombreCompleto && <small className="error-campo">{errores.nombreCompleto}</small>}
        </label>
        {esVeterinario ? (
          <>
            <label className="campo">
              <span>Teléfono</span>
              <input className="input" type="tel" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
              {errores.telefono && <small className="error-campo">{errores.telefono}</small>}
            </label>
            <label className="campo">
              <span>Email</span>
              <input className="input" type="email" value={form.email} maxLength={120} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              {errores.email && <small className="error-campo">{errores.email}</small>}
            </label>
          </>
        ) : null}
        <p className="texto-suave">
          El usuario, el rol, la clínica y el número de colegiado no se cambian aquí: identifican a la persona
          en los pedidos y firmas que ya existen.
        </p>
      </form>
    </Modal>
  )
}
