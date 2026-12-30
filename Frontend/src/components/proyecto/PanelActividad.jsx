import React from "react";

const getIconoActividad = (tipo) => {
  switch (tipo) {
    case "bloqueo":
      return <span className="text-[#C58A22]">✏️</span>;
    case "edicion":
      return <span className="text-[#287EAB]">💾</span>;
    case "eliminacion":
      return <span className="text-[#C65B62]">🗑️</span>;
    case "conexion":
      return <span className="text-[#269B78]">🟢</span>;
    case "desconexion":
      return <span className="text-[#8193A3]">⚪</span>;
    default:
      return <span className="text-[#6B8194]">ℹ️</span>;
  }
};

const formatearHora = (timestamp) => {
  if (!timestamp) return "";
  const fecha = new Date(timestamp);
  return fecha.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

const PanelActividad = ({ abierto, onCerrar, usuariosConectados = [], actividades = [] }) => {
  return (
    <>
      {/* El fondo comienza debajo del navbar para mantener la navegación visible. */}
      <div
        onClick={onCerrar}
        className={`fixed inset-x-0 bottom-0 top-[150px] lg:top-[114px] bg-[#0D3559]/25 backdrop-blur-[1px] z-[1490] transition-opacity duration-300 ease-out motion-reduce:transition-none ${
          abierto ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Panel de actividad alineado debajo del navbar. */}
      <aside
        className={`fixed right-0 top-[150px] lg:top-[114px] bottom-0 w-80 max-w-[calc(100vw-1rem)] bg-white border-l border-[#D8E4ED] text-[#153C5B] z-[1500] flex flex-col shadow-2xl transform transition-all duration-300 ease-in-out motion-reduce:transition-none ${
          abierto
            ? "translate-x-0 opacity-100 pointer-events-auto"
            : "translate-x-full opacity-0 pointer-events-none"
        }`}
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D8E4ED] bg-[#F4F8FB]">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-[#287EAB]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <h3 className="text-sm font-semibold tracking-wide text-[#153C5B] uppercase">Trazabilidad en Vivo</h3>
          </div>
          <button
            onClick={onCerrar}
            className="text-[#6B8194] hover:text-[#153C5B] transition-colors text-lg font-bold p-1 leading-none rounded hover:bg-[#EAF3FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#287EAB]"
            title="Cerrar panel"
            aria-label="Cerrar panel de actividad"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Usuarios activos */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B8194]">
                En línea ahora ({usuariosConectados.length})
              </h4>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#6BD5A5] opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#269B78]"></span>
              </span>
            </div>

            <div className="space-y-2">
              {usuariosConectados.length === 0 ? (
                <p className="text-xs text-[#8193A3] italic">No hay colaboradores conectados.</p>
              ) : (
                usuariosConectados.map((usr, idx) => (
                  <div
                    key={`${usr.id}-${idx}`}
                    className="flex items-center gap-3 p-2.5 rounded-lg bg-[#F4F8FB] border border-[#E2EBF2]"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#EAF3FA] border border-[#B9D5E8] flex items-center justify-center font-bold text-xs text-[#155B91]">
                      {usr.name ? usr.name.slice(0, 2).toUpperCase() : "US"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-[#153C5B] truncate">{usr.name}</p>
                      <p className="text-[11px] text-[#6B8194] truncate flex items-center gap-1">
                        {usr.accion !== "Viendo el mapa" ? (
                          <span className="text-[#B7791F] font-medium">⚡ {usr.accion}</span>
                        ) : (
                          <span>Viendo el mapa</span>
                        )}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Feed cronológico de cambios */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#6B8194] mb-3">
              Historial de eventos
            </h4>

            {actividades.length === 0 ? (
              <p className="text-xs text-[#8193A3] italic">Sin actividad registrada en esta sesión.</p>
            ) : (
              <div className="relative border-l border-[#D8E4ED] ml-2 space-y-4">
                {actividades.map((actividad, index) => (
                  <div key={actividad.id ? `${actividad.id}-${index}` : index} className="relative pl-5 text-xs">
                    <div className="absolute -left-1.5 top-0.5 w-3 h-3 rounded-full bg-white border border-[#9DB8CC] flex items-center justify-center text-[8px] text-[#287EAB]">
                      •
                    </div>

                    <div className="bg-[#F8FAFC] p-2 rounded-lg border border-[#E2EBF2]">
                      <div className="flex items-center justify-between text-[10px] text-[#8193A3] mb-0.5">
                        <span className="flex items-center gap-1 min-w-0">
                          {getIconoActividad(actividad.tipo)}
                          <strong className="text-[#36566F] font-semibold truncate">{actividad.usuario}</strong>
                        </span>
                        <span className="shrink-0">{formatearHora(actividad.timestamp)}</span>
                      </div>
                      <p className="text-[#52697C] text-[11px] leading-relaxed">{actividad.descripcion}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[#D8E4ED] bg-[#F4F8FB] text-[11px] text-[#8193A3] text-center">
          Sesión sincronizada vía WebSocket
        </div>
      </aside>
    </>
  );
};

export default PanelActividad;
