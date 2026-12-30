import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { calcularNivelEmision25, MODELO_CNOSSOS } from "./modeloRuido";

const tiposCalle = ["Calle", "Avenida", "Pasaje", "Calle principal"];

const colores = [
  "#FF0000",
  "#0000FF",
  "#00AA00",
  "#FFFF00",
  "#FFA500",
  "#800080",
  "#000000",
  "#FFFFFF",
];

const CalleModal = ({
  abierto,
  datosIniciales,
  modeloCalculo,
  onGuardar,
  onEliminar,
  onCancelar,
  error,
}) => {
  const [nombreCalle, setNombreCalle] = useState("");
  const [tipoCalle, setTipoCalle] = useState(tiposCalle[0]);
  const [colorCalle, setColorCalle] = useState("#FF0000");
  const [grandes, setGrandes] = useState(0);
  const [medianos, setMedianos] = useState(0);
  const [pequenos, setPequenos] = useState(0);
  const [motos, setMotos] = useState(0);
  const [velocidad, setVelocidad] = useState(50);
  const [tipoSuperficie, setTipoSuperficie] = useState('asfalto_no_ranurado');
  const [periodoConteo, setPeriodoConteo] = useState("15_minutos");
  const [nivelRuidoEstimado, setNivelRuidoEstimado] = useState(null);

  const esEdicion = Boolean(datosIniciales?.id);
  const esCNOSSOS = modeloCalculo === MODELO_CNOSSOS;

  useEffect(() => {
    const nivel = calcularNivelEmision25(
      {
        trafico_vehiculos_pequenos: pequenos,
        trafico_vehiculos_medianos: medianos,
        trafico_vehiculos_grandes: grandes,
        trafico_motocicletas: motos,
        velocidadPromedio: velocidad,
        tipoSuperficie,
        periodoConteo,
      },
      modeloCalculo
    );
    setNivelRuidoEstimado(nivel);
  }, [pequenos, medianos, grandes, motos, velocidad, tipoSuperficie, periodoConteo, modeloCalculo]);

  useEffect(() => {
    if (!abierto) return;

    setNombreCalle(datosIniciales?.nombre_calle || "");
    setTipoCalle(datosIniciales?.tipo_calle || tiposCalle[0]);
    setColorCalle(datosIniciales?.color_asignado || "#FF0000");
    setGrandes(datosIniciales?.trafico_vehiculos_grandes ?? 0);
    setMedianos(datosIniciales?.trafico_vehiculos_medianos ?? 0);
    setPequenos(datosIniciales?.trafico_vehiculos_pequenos ?? 0);
    setMotos(datosIniciales?.trafico_motocicletas ?? 0);
    setVelocidad(datosIniciales?.velocidadPromedio ?? 50);
    setTipoSuperficie(datosIniciales?.tipoSuperficie || "asfalto_no_ranurado");
    setPeriodoConteo(datosIniciales?.periodoConteo || "15_minutos");
  }, [abierto, datosIniciales]);

  if (!abierto) return null;

  const cambiarNumero = (e, setter) => {
    const valor = e.target.value.replace(/\D/g, "");
    setter(valor === "" ? 0 : Number(valor));
  };

  const handleGuardar = () => {
    onGuardar({
      nombre_calle: nombreCalle.trim(),
      tipo_calle: tipoCalle,
      color_asignado: colorCalle,
      trafico_vehiculos_grandes: grandes,
      trafico_vehiculos_medianos: medianos,
      trafico_vehiculos_pequenos: pequenos,
      ...(esCNOSSOS ? { trafico_motocicletas: motos } : {}),
      velocidadPromedio: velocidad,
      tipoSuperficie,
      periodoConteo,
    });
  };

  const contenido = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4 animate-[fadeIn_0.15s_ease-out]">
      <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-lg bg-[#c8def9] p-5 text-[#052B59]/90 shadow-2xl animate-[modalIn_0.18s_ease-out]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-extrabold">{esEdicion ? "Editar calle" : "Nueva calle"}</h2>
          {!esEdicion && (
            <span className="border border-[#70adf7] px-2 py-0.5 text-[10px] font-medium text-[#70adf7]">
              Trazo pendiente de guardar
            </span>
          )}
        </div>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-[#052B59] font-bold">Nombre</span>
          <input
            type="text"
            value={nombreCalle}
            onChange={(e) => setNombreCalle(e.target.value)}
            placeholder="Ej: Av. Picarte"
            className="w-full border border-slate-300 bg-white/90 px-3 py-2 text-sm text-[#4B5563] outline-none rounded-lg focus:border-[#70adf7]"
          />
        </label>
        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-[#052B59] font-bold">Tipo de calle</span>
          <select
            value={tipoCalle}
            onChange={(e) => setTipoCalle(e.target.value)}
            className="w-full border border-slate-300  bg-white/90 px-3 py-2 text-sm text-[#4B5563] outline-none rounded-lg focus:border-[#70adf7]"
          >
            {tiposCalle.map((tipo) => (
              <option key={tipo} value={tipo}>
                {tipo}
              </option>
            ))}
          </select>
        </label>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-[#052B59] font-bold">Período de conteo</span>
          <select
            value={periodoConteo}
            onChange={(e) => setPeriodoConteo(e.target.value)}
            className="w-full border border-slate-300 bg-white/90 px-3 py-2 text-sm text-[#4B5563] outline-none rounded-lg focus:border-[#70adf7]"
          >
            <option value="15_minutos">15 minutos</option>
            <option value="por_hora">Por hora</option>
          </select>
        </label>

        <p className="mb-2 text-xs text-[#052B59] font-bold">
          Tráfico vehicular contado en {periodoConteo === "15_minutos" ? "15 minutos" : "una hora"}
        </p>
        <div className="mb-5 flex flex-col gap-2">
          <label className="flex items-center justify-between text-sm">
            <span>Vehículos livianos / pequeños</span>
            <input
              type="text"
              inputMode="numeric"
              value={pequenos}
              onChange={(e) => cambiarNumero(e, setPequenos)}
              className="w-20 border border-dash-border bg-white/90 px-2 py-1 text-right text-[#4B5563] rounded-xl outline-none focus:border-[#70adf7]"
            />
          </label>

          <label className="flex items-center justify-between text-sm">
            <span>Vehículos medianos</span>
            <input
              type="text"
              inputMode="numeric"
              value={medianos}
              onChange={(e) => cambiarNumero(e, setMedianos)}
              className="w-20 border border-dash-border bg-white/90 px-2 py-1 text-right text-[#4B5563] rounded-xl outline-none focus:border-[#70adf7]"
            />
          </label>

          <label className="flex items-center justify-between text-sm">
            <span>Vehículos pesados / grandes</span>
            <input
              type="text"
              inputMode="numeric"
              value={grandes}
              onChange={(e) => cambiarNumero(e, setGrandes)}
              className="w-20 border border-dash-border bg-white/90 px-2 py-1 text-right text-[#4B5563] rounded-xl outline-none focus:border-[#70adf7]"
            />
          </label>

          {esCNOSSOS && (
            <label className="flex items-center justify-between text-sm">
              <span>Motocicletas</span>
              <input
                type="text"
                inputMode="numeric"
                value={motos}
                onChange={(e) => cambiarNumero(e, setMotos)}
                className="w-20 border border-dash-border bg-white/90 px-2 py-1 text-right text-[#4B5563] rounded-xl outline-none focus:border-[#70adf7]"
              />
            </label>
          )}
        </div>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block text-xs text-[#052B59] font-bold">Velocidad promedio (km/h)</span>
          <input
            type="number"
            min="1"
            value={velocidad}
            onChange={(e) => setVelocidad(Math.max(1, Number(e.target.value) || 1))}
            className="w-full border border-dash-border bg-white/90 px-3 py-2 text-sm text-[#4B5563] outline-none rounded-lg focus:border-[#70adf7]"
          />
        </label>

        {!esCNOSSOS && (
        <label className="mb-4 block text-sm">
          <span className="mb-1 block text-xs text-[#052B59]">Tipo de superficie</span>
          <select
            value={tipoSuperficie}
            onChange={(e) => setTipoSuperficie(e.target.value)}
            className="w-full border border-dash-border bg-white/90 px-3 py-2 text-sm text-[#4B5563] outline-none rounded-lg focus:border-[#70adf7]"
          >
            <option value="asfalto_no_ranurado">Asfalto no ranurado</option>
            <option value="concreto_asfalto_rasurado">Concreto ranurado</option>
            <option value="pedregosa_lisa">Superficie pedregosa lisa</option>
            <option value="pedregosa_rugosa">Superficie pedregosa rugosa</option>
            <option value="asfalto_poroso_15_11">Asfalto poroso 15/11</option>
            <option value="asfalto_poroso_15_8">Asfalto poroso 15/8</option>
          </select>
        </label>
        )}

        <p className="mb-5 text-sm text-[#052B59]/80" aria-live="polite">
          Nivel de ruido estimado:{" "}
          <strong className="text-[#4B5563] ">
            {nivelRuidoEstimado === null ? "Sin tráfico" : `${nivelRuidoEstimado} dB(A) a 25 m`}
          </strong>
        </p>

        {error && <p className="mb-4 text-sm text-red-400" role="alert">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleGuardar}
            className="flex-1 bg-[#70adf7] px-3 py-2 text-sm font-semibold rounded-lg text-[#052B59] hover:opacity-90"
          >
            {esEdicion ? "Actualizar datos" : "Guardar calle"}
          </button>
          <button
            type="button"
            onClick={onCancelar}
            className="flex-1 border border-slate-300/30 px-3 py-2 text-sm font-semibold rounded-lg text-[#052B59] hover:bg-[#70adf7]/50"
          >
            Cancelar
          </button>
        </div>

        {esEdicion && (
          <button
            type="button"
            onClick={onEliminar}
            className="mt-3 w-full border border-red-500 px-3 py-2 text-sm font-semibold rounded-lg text-red-400 hover:bg-red-500/10"
          >
            Eliminar calle
          </button>
        )}
      </div>
    </div>
  );

  return createPortal(contenido, document.body);
};

export default CalleModal;