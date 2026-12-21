import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import DeleteConfirmModal from "../proyecto/DeleteConfirmModal";
import * as api from "./adminService";

const leerUsuario = () => {
  try { return JSON.parse(localStorage.getItem("user")) || {}; }
  catch { return {}; }
};

const Badge = ({ activo, children }) => (
  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${activo ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
    {children}
  </span>
);

const Metricas = ({ data, cargando, error }) => {
  const tarjetas = data ? [
    ["Usuarios", data.totalUsuarios, `${data.usuariosActivos} activos · ${data.usuariosSuspendidos} suspendidos · ${data.totalAdmins} admins`],
    ["Proyectos", data.totalProyectos, `${data.proyectosPublicos} públicos · ${data.proyectosPrivados} privados`],
    ["Calles", data.totalCalles, "Calles registradas"],
  ] : [];
  return (
    <div>
      {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="grid gap-3 md:grid-cols-3">
        {tarjetas.map(([titulo, valor, detalle]) => (
          <div key={titulo} className="rounded-xl border border-[#D8E4ED] bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#52697C]">{titulo}</p>
            <p className="mt-2 text-3xl font-extrabold text-[#0D3559]">{cargando ? "…" : valor}</p>
            <p className="mt-1 text-xs text-[#718397]">{detalle}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

const Paginacion = ({ meta, onPage }) => (
  <div className="flex items-center justify-between gap-3 pt-4 text-sm">
    <span className="text-[#718397]">{meta?.total ?? 0} resultados</span>
    <div className="flex gap-2">
      <button type="button" disabled={!meta || meta.page <= 1} onClick={() => onPage(meta.page - 1)} className="rounded-lg border border-[#D8E4ED] px-3 py-2 disabled:opacity-40">Anterior</button>
      <button type="button" disabled={!meta || meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} className="rounded-lg border border-[#D8E4ED] px-3 py-2 disabled:opacity-40">Siguiente</button>
    </div>
  </div>
);

export default function AdminPanel() {
  const [pestana, setPestana] = useState("usuarios");
  const [metricas, setMetricas] = useState(null);
  const [cargandoMetricas, setCargandoMetricas] = useState(true);
  const [errorMetricas, setErrorMetricas] = useState("");
  const [feedback, setFeedback] = useState("");
  const [errorAccion, setErrorAccion] = useState("");
  const [confirmacion, setConfirmacion] = useState(null);
  const [cargandoAccion, setCargandoAccion] = useState(false);
  const [currentUser] = useState(leerUsuario);

  const [usuarios, setUsuarios] = useState([]);
  const [metaUsuarios, setMetaUsuarios] = useState(null);
  const [cargandoUsuarios, setCargandoUsuarios] = useState(false);
  const [busquedaUsuarios, setBusquedaUsuarios] = useState("");
  const [filtroRol, setFiltroRol] = useState("");
  const [filtroActivo, setFiltroActivo] = useState("");
  const [paginaUsuarios, setPaginaUsuarios] = useState(1);

  const [proyectos, setProyectos] = useState([]);
  const [metaProyectos, setMetaProyectos] = useState(null);
  const [cargandoProyectos, setCargandoProyectos] = useState(false);
  const [busquedaProyectos, setBusquedaProyectos] = useState("");
  const [visibilidad, setVisibilidad] = useState("");
  const [estadoProyecto, setEstadoProyecto] = useState("");
  const [modelo, setModelo] = useState("");
  const [paginaProyectos, setPaginaProyectos] = useState(1);

  const cargarMetricas = useCallback(async () => {
    setCargandoMetricas(true);
    setErrorMetricas("");
    try { setMetricas((await api.getMetrics()).data.data); }
    catch (error) { setErrorMetricas(error.response?.data?.error || "No se pudieron cargar las métricas."); }
    finally { setCargandoMetricas(false); }
  }, []);

  const cargarUsuarios = useCallback(async () => {
    setCargandoUsuarios(true);
    try {
      const response = await api.getUsers({
        search: busquedaUsuarios || undefined,
        admin: filtroRol || undefined,
        activo: filtroActivo || undefined,
        page: paginaUsuarios,
        limit: 20,
      });
      setUsuarios(response.data.data || []);
      setMetaUsuarios(response.data.meta);
    } catch (error) { setErrorAccion(error.response?.data?.error || "No se pudieron cargar los usuarios."); }
    finally { setCargandoUsuarios(false); }
  }, [busquedaUsuarios, filtroRol, filtroActivo, paginaUsuarios]);

  const cargarProyectos = useCallback(async () => {
    setCargandoProyectos(true);
    try {
      const response = await api.getProjects({
        search: busquedaProyectos || undefined,
        es_publico: visibilidad || undefined,
        estado: estadoProyecto || undefined,
        modeloCalculo: modelo || undefined,
        page: paginaProyectos,
        limit: 20,
      });
      setProyectos(response.data.data || []);
      setMetaProyectos(response.data.meta);
    } catch (error) { setErrorAccion(error.response?.data?.error || "No se pudieron cargar los proyectos."); }
    finally { setCargandoProyectos(false); }
  }, [busquedaProyectos, visibilidad, estadoProyecto, modelo, paginaProyectos]);

  useEffect(() => { cargarMetricas(); }, [cargarMetricas]);
  useEffect(() => { cargarUsuarios(); }, [cargarUsuarios]);
  useEffect(() => { cargarProyectos(); }, [cargarProyectos]);

  const ejecutarConfirmacion = async () => {
    if (!confirmacion) return;
    setCargandoAccion(true);
    setFeedback("");
    setErrorAccion("");
    try {
      await confirmacion.action();
      setFeedback(confirmacion.success || "Operación completada.");
      setConfirmacion(null);
      await Promise.all([cargarMetricas(), cargarUsuarios(), cargarProyectos()]);
    } catch (error) {
      setErrorAccion(error.response?.data?.error || "No se pudo completar la operación.");
    } finally {
      setCargandoAccion(false);
    }
  };

  const cambiarRol = (usuario) => {
    const accion = () => api.updateUserRole(usuario.id, !usuario.admin);
    if (usuario.admin) {
      setConfirmacion({
        title: "Quitar rol de administrador",
        message: `¿Quitar el rol administrador a ${usuario.name}?`,
        warning: "El usuario perderá acceso al panel de administración.",
        confirmLabel: "Quitar admin",
        proyecto: usuario,
        action: accion,
        success: "Rol actualizado.",
      });
    } else ejecutarAccionRapida(accion, "Rol actualizado.");
  };

  const cambiarEstado = (usuario) => {
    const accion = () => api.updateUserStatus(usuario.id, !usuario.activo);
    if (usuario.activo) {
      setConfirmacion({
        title: "Suspender cuenta",
        message: `¿Suspender la cuenta de ${usuario.name}?`,
        warning: "La sesión del usuario será cerrada y no podrá iniciar sesión.",
        confirmLabel: "Suspender",
        proyecto: usuario,
        action: accion,
        success: "Estado actualizado.",
      });
    } else ejecutarAccionRapida(accion, "Cuenta reactivada.");
  };

  const ejecutarAccionRapida = async (accion, success) => {
    setErrorAccion("");
    setFeedback("");
    try { await accion(); setFeedback(success); await Promise.all([cargarMetricas(), cargarUsuarios()]); }
    catch (error) { setErrorAccion(error.response?.data?.error || "No se pudo completar la operación."); }
  };

  const publicarProyecto = async (proyecto) =>
    ejecutarAccionRapida(() => api.updateProjectModeration(proyecto.id, { es_publico: !Boolean(proyecto.es_publico) }), "Visibilidad actualizada.");

  const eliminarProyecto = (proyecto) => setConfirmacion({
    title: "Eliminar proyecto",
    message: `¿Eliminar el proyecto "${proyecto.nombre}"?`,
    warning: "Se eliminarán también las calles, colaboradores y valoraciones del proyecto.",
    confirmLabel: "Eliminar proyecto",
    proyecto,
    action: () => api.deleteProject(proyecto.id),
    success: "Proyecto eliminado.",
  });

  const origen = (usuario) => usuario.provider ? "Google" : "Local";

  return (
    <main className="min-h-screen bg-[#F4F7FA] py-8">
      <div className="mx-auto max-w-[1500px] px-4 sm:px-6 lg:px-10">
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold text-[#0D3559]">Panel de administración</h1>
          <p className="mt-1 text-sm text-[#718397]">Gestión centralizada de cuentas y proyectos.</p>
        </div>
        <Metricas data={metricas} cargando={cargandoMetricas} error={errorMetricas} />

        {(feedback || errorAccion) && (
          <div className={`mt-5 flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${errorAccion ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
            <span>{errorAccion || feedback}</span>
            <button type="button" onClick={() => { setFeedback(""); setErrorAccion(""); }} className="font-bold">×</button>
          </div>
        )}

        <div className="mt-6 border-b border-[#D8E4ED]">
          {["usuarios", "proyectos"].map((tab) => (
            <button key={tab} type="button" onClick={() => setPestana(tab)} className={`mr-2 px-5 py-3 text-sm font-bold ${pestana === tab ? "border-b-2 border-[#155B91] text-[#155B91]" : "text-[#718397]"}`}>
              {tab === "usuarios" ? "Usuarios" : "Proyectos"}
            </button>
          ))}
        </div>

        {pestana === "usuarios" ? (
          <section className="mt-5 rounded-xl border border-[#D8E4ED] bg-white">
            <div className="grid gap-3 border-b border-[#D8E4ED] p-4 md:grid-cols-3">
              <input value={busquedaUsuarios} onChange={(e) => { setBusquedaUsuarios(e.target.value); setPaginaUsuarios(1); }} placeholder="Buscar nombre o correo" className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm" />
              <select value={filtroRol} onChange={(e) => { setFiltroRol(e.target.value); setPaginaUsuarios(1); }} className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm">
                <option value="">Rol: Todos</option><option value="true">Administradores</option><option value="false">Usuarios</option>
              </select>
              <select value={filtroActivo} onChange={(e) => { setFiltroActivo(e.target.value); setPaginaUsuarios(1); }} className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm">
                <option value="">Estado: Todos</option><option value="true">Activos</option><option value="false">Suspendidos</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[950px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase text-[#718397]"><tr>{["Usuario","Correo","Origen","Rol","Estado","Proyectos propios","Colaboraciones","Acciones"].map((h)=><th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
                <tbody>
                  {usuarios.map((usuario) => (
                    <tr key={usuario.id} className="border-t border-[#E7EDF3]">
                      <td className="px-4 py-3 font-semibold text-[#153C5B]">{usuario.name}</td>
                      <td className="px-4 py-3">{usuario.mail}</td>
                      <td className="px-4 py-3">{origen(usuario)}</td>
                      <td className="px-4 py-3"><Badge activo={Boolean(usuario.admin)}>{usuario.admin ? "Admin" : "Usuario"}</Badge></td>
                      <td className="px-4 py-3"><Badge activo={Boolean(usuario.activo)}>{usuario.activo ? "Activo" : "Suspendido"}</Badge></td>
                      <td className="px-4 py-3">{usuario.proyectosCount ?? 0}</td>
                      <td className="px-4 py-3">{usuario.colaboracionesCount ?? 0}</td>
                      <td className="px-4 py-3">
                        {Number(usuario.id) === Number(currentUser.id) ? <span className="text-xs font-bold text-[#718397]">Tu cuenta</span> : (
                          <div className="flex gap-2">
                            <button type="button" onClick={() => cambiarRol(usuario)} className="rounded-lg border border-[#D8E4ED] px-2 py-1.5 text-xs">{usuario.admin ? "Quitar admin" : "Hacer admin"}</button>
                            <button type="button" onClick={() => cambiarEstado(usuario)} className="rounded-lg border border-[#D8E4ED] px-2 py-1.5 text-xs">{usuario.activo ? "Suspender" : "Reactivar"}</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!cargandoUsuarios && usuarios.length === 0 && <tr><td colSpan="8" className="px-4 py-8 text-center text-[#718397]">No hay usuarios.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="p-4"><Paginacion meta={metaUsuarios} onPage={setPaginaUsuarios} /></div>
          </section>
        ) : (
          <section className="mt-5 rounded-xl border border-[#D8E4ED] bg-white">
            <div className="grid gap-3 border-b border-[#D8E4ED] p-4 md:grid-cols-4">
              <input value={busquedaProyectos} onChange={(e) => { setBusquedaProyectos(e.target.value); setPaginaProyectos(1); }} placeholder="Buscar proyecto/comuna/propietario" className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm" />
              <select value={visibilidad} onChange={(e) => { setVisibilidad(e.target.value); setPaginaProyectos(1); }} className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm"><option value="">Visibilidad: Todos</option><option value="true">Públicos</option><option value="false">Privados</option></select>
              <select value={estadoProyecto} onChange={(e) => { setEstadoProyecto(e.target.value); setPaginaProyectos(1); }} className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm"><option value="">Estado: Todos</option>{["borrador","procesando","listo","error"].map(v => <option key={v} value={v}>{v}</option>)}</select>
              <select value={modelo} onChange={(e) => { setModelo(e.target.value); setPaginaProyectos(1); }} className="rounded-lg border border-[#D8E4ED] px-3 py-2 text-sm"><option value="">Modelo: Todos</option><option value="RLS90">RLS90</option><option value="CNOSSOS">CNOSSOS</option></select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1150px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase text-[#718397]"><tr>{["Proyecto","Propietario","Modelo","Estado","Visibilidad","Calles","Colaboradores","Valoración","Última modificación","Acciones"].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
                <tbody>
                  {proyectos.map((proyecto) => (
                    <tr key={proyecto.id} className="border-t border-[#E7EDF3]">
                      <td className="px-4 py-3"><p className="font-semibold text-[#153C5B]">{proyecto.nombre}</p><p className="text-xs text-[#718397]">{[proyecto.comuna, proyecto.region].filter(Boolean).join(" · ")}</p></td>
                      <td className="px-4 py-3"><p>{proyecto.propietario?.name}</p><p className="text-xs text-[#718397]">{proyecto.propietario?.mail}</p></td>
                      <td className="px-4 py-3">{proyecto.modeloCalculo}</td>
                      <td className="px-4 py-3">{proyecto.estado}</td>
                      <td className="px-4 py-3"><Badge activo={Boolean(proyecto.es_publico)}>{proyecto.es_publico ? "Público" : "Privado"}</Badge></td>
                      <td className="px-4 py-3">{proyecto.callesCount ?? 0}</td>
                      <td className="px-4 py-3">{proyecto.colaboradoresCount ?? 0}</td>
                      <td className="px-4 py-3">{proyecto.valoracionPromedio == null ? "—" : Number(proyecto.valoracionPromedio).toFixed(1)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{proyecto.fecha_modificacion ? new Intl.DateTimeFormat("es-CL", { dateStyle: "short", timeStyle: "short" }).format(new Date(proyecto.fecha_modificacion)) : "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <Link to={`/proyectos/${proyecto.id}/mapa`} className="rounded-lg border border-[#D8E4ED] px-2 py-1.5 text-xs text-[#155B91]">Abrir mapa</Link>
                          <button type="button" onClick={() => publicarProyecto(proyecto)} className="rounded-lg border border-[#D8E4ED] px-2 py-1.5 text-xs">{proyecto.es_publico ? "Ocultar" : "Publicar"}</button>
                          <button type="button" onClick={() => eliminarProyecto(proyecto)} className="rounded-lg border border-red-200 px-2 py-1.5 text-xs text-red-700">Eliminar</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!cargandoProyectos && proyectos.length === 0 && <tr><td colSpan="10" className="px-4 py-8 text-center text-[#718397]">No hay proyectos.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="p-4"><Paginacion meta={metaProyectos} onPage={setPaginaProyectos} /></div>
          </section>
        )}
      </div>

      {confirmacion && (
        <DeleteConfirmModal
          proyecto={confirmacion.proyecto}
          title={confirmacion.title}
          message={confirmacion.message}
          warning={confirmacion.warning}
          confirmLabel={confirmacion.confirmLabel}
          isLoading={cargandoAccion}
          onCancel={() => setConfirmacion(null)}
          onConfirm={ejecutarConfirmacion}
        />
      )}
    </main>
  );
}
