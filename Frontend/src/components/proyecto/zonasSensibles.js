import L from "leaflet";
import { TIPOS_ZONA_SENSIBLE } from "./estadisticasRuido.js";

export const crearIdZonaSensible = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `zs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const detectarNombreAutomatico = (nombre, tipo) => {
  const definicion = TIPOS_ZONA_SENSIBLE[tipo];
  if (!definicion) return { nombreAutomatico: false, numeroAuto: null };
  const prefijo = `${definicion.etiqueta} `;
  if (!nombre.startsWith(prefijo)) return { nombreAutomatico: false, numeroAuto: null };
  const numero = Number(nombre.slice(prefijo.length));
  if (!Number.isInteger(numero) || numero < 1) {
    return { nombreAutomatico: false, numeroAuto: null };
  }
  return { nombreAutomatico: true, numeroAuto: numero };
};

export const normalizarZonasSensibles = (valor) => {
  let lista = valor;
  if (typeof lista === "string") {
    try {
      lista = JSON.parse(lista);
    } catch {
      lista = [];
    }
  }
  if (!Array.isArray(lista)) return [];

  const idsVistos = new Set();
  const resultado = [];

  lista.forEach((item, indice) => {
    if (!item || typeof item !== "object") return;
    const tipo = String(item.tipo ?? "").trim();
    if (!TIPOS_ZONA_SENSIBLE[tipo]) return;

    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return;
    }

    let id = item.id != null ? String(item.id).trim().slice(0, 64) : "";
    if (!id || idsVistos.has(id)) id = crearIdZonaSensible();
    idsVistos.add(id);

    const nombreGuardado = typeof item.nombre === "string" ? item.nombre.trim().slice(0, 60) : "";
    const nombre = nombreGuardado || `Zona sensible ${indice + 1}`;
    const { nombreAutomatico, numeroAuto } = nombreGuardado
      ? detectarNombreAutomatico(nombre, tipo)
      : { nombreAutomatico: false, numeroAuto: null };

    resultado.push({
      id,
      nombre,
      tipo,
      lat,
      lng,
      nombreAutomatico,
      numeroAuto,
    });
  });

  return resultado;
};

export const serializarZonaSensible = (zona) => {
  const posicion = zona.layer?.getLatLng
    ? zona.layer.getLatLng()
    : { lat: zona.lat, lng: zona.lng };
  return {
    id: String(zona.id ?? crearIdZonaSensible()),
    nombre: String(zona.nombre ?? "").trim().slice(0, 60),
    tipo: zona.tipo,
    lat: Number(posicion.lat),
    lng: Number(posicion.lng),
  };
};

export const serializarZonasSensibles = (zonas) =>
  (Array.isArray(zonas) ? zonas : []).map(serializarZonaSensible);

export const crearIconoZonaSensible = (tipo) => {
  const definicion = TIPOS_ZONA_SENSIBLE[tipo] || {
    etiqueta: "Zona sensible",
    color: "#334155",
  };
  const inicial = definicion.etiqueta.charAt(0).toUpperCase();
  return L.divIcon({
    className: "marcador-zona-sensible",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    tooltipAnchor: [0, -14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${definicion.color};border:2px solid #ffffff;box-shadow:0 1px 5px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;color:#ffffff;font:700 12px system-ui,sans-serif">${inicial}</div>`,
  });
};
