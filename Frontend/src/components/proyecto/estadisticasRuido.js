import { NIVEL_CORTE_DB, NIVELES_RUIDO } from "./nivelesRuido.js";
import {
  calcularNivelEnPunto,
  crearProyeccionParaCalles,
  distanciaMinimaCuadrada,
  prepararFuentes,
} from "./ruidoPropagacion.js";

export const UMBRALES_REFERENCIA_DB = [55, 65];
export const CANTIDAD_CALLES_RANKING = 10;

export const TIPOS_ZONA_SENSIBLE = {
  colegio: { etiqueta: "Colegio", nivelReferenciaDb: 55, color: "#2563eb" },
  hospital: { etiqueta: "Hospital", nivelReferenciaDb: 50, color: "#dc2626" },
  sala_cuna: { etiqueta: "Sala cuna", nivelReferenciaDb: 50, color: "#7c3aed" },
};

export const describirCalleParaInforme = (calle) => ({
  nombre: calle.nombre_calle || "Calle sin nombre",
  velocidad: Number(calle.velocidadPromedio) || 50,
  periodo: calle.periodoConteo || "15_minutos",
  superficie: calle.tipoSuperficie || "asfalto_no_ranurado",
  livianos: Number(calle.trafico_vehiculos_pequenos) || 0,
  medianos: Number(calle.trafico_vehiculos_medianos) || 0,
  pesados: Number(calle.trafico_vehiculos_grandes) || 0,
  motos: Number(calle.trafico_motocicletas) || 0,
});

export const etiquetaPeriodo = (periodo) => (periodo === "15_minutos" ? "15 minutos" : "1 hora");

const factorHorario = (periodo) => (periodo === "15_minutos" ? 4 : 1);

const largoPolilineaM = (latlngs, proyeccion) => {
  let total = 0;
  for (let i = 0; i < latlngs.length - 1; i += 1) {
    const dx = proyeccion.xDesdeLng(latlngs[i + 1][1]) - proyeccion.xDesdeLng(latlngs[i][1]);
    const dy = proyeccion.yDesdeLat(latlngs[i + 1][0]) - proyeccion.yDesdeLat(latlngs[i][0]);
    total += Math.hypot(dx, dy);
  }
  return total;
};

const segmentosDeCalle = (latlngs, proyeccion) => {
  const segmentos = new Float64Array((latlngs.length - 1) * 4);
  for (let i = 0; i < latlngs.length - 1; i += 1) {
    segmentos[i * 4] = proyeccion.xDesdeLng(latlngs[i][1]);
    segmentos[i * 4 + 1] = proyeccion.yDesdeLat(latlngs[i][0]);
    segmentos[i * 4 + 2] = proyeccion.xDesdeLng(latlngs[i + 1][1]);
    segmentos[i * 4 + 3] = proyeccion.yDesdeLat(latlngs[i + 1][0]);
  }
  return segmentos;
};

const capitalizar = (texto) => (texto ? texto.charAt(0).toUpperCase() + texto.slice(1).replace(/_/g, " ") : "Sin tipo");

const redondearUnDecimal = (valor) => Math.round(valor * 10) / 10;

const calcularZonasSensibles = (zonas, calles, proyeccion) => {
  if (!Array.isArray(zonas) || zonas.length === 0) return [];
  const callesValidas = calles.filter(
    (calle) => Array.isArray(calle.latlngs) && calle.latlngs.length >= 2
  );
  const calleConSegmentos = callesValidas.map((calle) => ({
    calle,
    segmentos: segmentosDeCalle(calle.latlngs, proyeccion),
  }));
  const fuentes = prepararFuentes(callesValidas, proyeccion);

  const resultados = zonas
    .filter((zona) => Number.isFinite(Number(zona?.lat)) && Number.isFinite(Number(zona?.lng)))
    .map((zona, indice) => {
      const px = proyeccion.xDesdeLng(Number(zona.lng));
      const py = proyeccion.yDesdeLat(Number(zona.lat));
      let cercana = null;
      let mejor = Infinity;
      for (const candidata of calleConSegmentos) {
        const distancia = distanciaMinimaCuadrada(px, py, candidata.segmentos);
        if (distancia < mejor) {
          mejor = distancia;
          cercana = candidata.calle;
        }
      }

      const tipo = TIPOS_ZONA_SENSIBLE[zona.tipo];
      const nivelReferencia = tipo ? tipo.nivelReferenciaDb : null;
      const nivelCalculado = fuentes.length > 0 ? calcularNivelEnPunto(px, py, fuentes) : -Infinity;
      const nivelRecibido = Number.isFinite(nivelCalculado)
        ? redondearUnDecimal(nivelCalculado)
        : null;
      const bajoCorte = fuentes.length > 0 && !Number.isFinite(nivelCalculado);

      let diferencia = null;
      let estado = "cumple";
      if (!tipo) {
        estado = "sinReferencia";
      } else if (fuentes.length === 0) {
        estado = "sinDatos";
      } else if (nivelRecibido === null) {
        // Sin energía dentro del alcance de las fuentes: está por debajo del corte (45 dB(A)).
        estado = "cumple";
      } else {
        diferencia = redondearUnDecimal(nivelRecibido - nivelReferencia);
        estado = diferencia > 0 ? "excede" : "cumple";
      }

      return {
        id: zona.id ?? null,
        nombre: zona.nombre || `Zona sensible ${indice + 1}`,
        tipo: tipo ? tipo.etiqueta : capitalizar(zona.tipo),
        calleNombre: cercana?.info?.nombre || "Calle sin nombre",
        distanciaM: cercana ? Math.sqrt(mejor) : null,
        nivelRecibido,
        nivelReferencia,
        diferencia,
        bajoCorte,
        estado,
      };
    });

  return resultados.sort((a, b) => {
    if (a.estado !== b.estado) {
      if (a.estado === "excede") return -1;
      if (b.estado === "excede") return 1;
    }
    return (b.diferencia ?? -Infinity) - (a.diferencia ?? -Infinity);
  });
};

const etiquetaBanda = ({ desde, hasta }) => (hasta === null ? `${desde} o más` : `${desde} – ${hasta}`);

const recorrerCeldasDentroDeZona = (poligonoPx, columnas, filas, celda, alVisitar) => {
  const n = poligonoPx.length;
  for (let j = 0; j < filas; j += 1) {
    const y = (j + 0.5) * celda;
    const cruces = [];
    for (let k = 0; k < n; k += 1) {
      const [x1, y1] = poligonoPx[k];
      const [x2, y2] = poligonoPx[(k + 1) % n];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        cruces.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    cruces.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cruces.length; c += 2) {
      const desde = Math.max(0, Math.ceil(cruces[c] / celda - 0.5));
      const hasta = Math.min(columnas - 1, Math.floor(cruces[c + 1] / celda - 0.5));
      for (let i = desde; i <= hasta; i += 1) alVisitar(i, j);
    }
  }
};

export function calcularEstadisticasRuido({
  calles,
  niveles,
  columnas,
  filas,
  celda,
  poligonoPx,
  metrosPorPxEnFila,
  zonasSensibles,
}) {
  const bandas = NIVELES_RUIDO.map((nivel) => ({
    etiqueta: etiquetaBanda(nivel),
    color: nivel.color,
    desde: nivel.desde,
    areaM2: 0,
  }));
  const bajoCorte = { etiqueta: `Menos de ${NIVEL_CORTE_DB}`, color: null, desde: -Infinity, areaM2: 0 };
  const umbrales = UMBRALES_REFERENCIA_DB.map((umbral) => ({ umbral, areaM2: 0 }));
  let areaZonaM2 = 0;
  let nivelMaximoDb = -Infinity;

  recorrerCeldasDentroDeZona(poligonoPx, columnas, filas, celda, (i, j) => {
    const lado = celda * metrosPorPxEnFila(j);
    const area = lado * lado;
    const nivel = niveles[j * columnas + i];
    areaZonaM2 += area;
    if (nivel > nivelMaximoDb) nivelMaximoDb = nivel;
    if (!(nivel >= NIVEL_CORTE_DB)) {
      bajoCorte.areaM2 += area;
      return;
    }
    let indice = 0;
    for (let b = bandas.length - 1; b >= 0; b -= 1) {
      if (nivel >= bandas[b].desde) {
        indice = b;
        break;
      }
    }
    bandas[indice].areaM2 += area;
    for (const u of umbrales) if (nivel >= u.umbral) u.areaM2 += area;
  });

  const aPorcentaje = (areaM2) => (areaZonaM2 > 0 ? (areaM2 / areaZonaM2) * 100 : 0);
  const distribucion = [bajoCorte, ...bandas].map((b) => ({ ...b, porcentaje: aPorcentaje(b.areaM2) }));

  const proyeccion = crearProyeccionParaCalles(calles);
  const detalleCalles = calles
    .map((calle) => {
      const info = calle.info || {};
      const periodo = info.periodo || "15_minutos";
      const flujoHora =
        ((info.livianos || 0) + (info.medianos || 0) + (info.pesados || 0) + (info.motos || 0)) *
        factorHorario(periodo);
      return {
        nombre: info.nombre || "Calle sin nombre",
        largoM: largoPolilineaM(calle.latlngs, proyeccion),
        velocidad: info.velocidad ?? null,
        livianos: info.livianos || 0,
        medianos: info.medianos || 0,
        pesados: info.pesados || 0,
        motos: info.motos || 0,
        periodo,
        flujoHora,
        nivel25: calle.nivel,
        bandasA: calle.bandasA || null,
      };
    })
    .sort((a, b) => b.nivel25 - a.nivel25);

  return {
    areaZonaM2,
    nivelMaximoDb: Number.isFinite(nivelMaximoDb) ? nivelMaximoDb : null,
    distribucion,
    umbrales: umbrales.map((u) => ({ ...u, porcentaje: aPorcentaje(u.areaM2) })),
    calles: detalleCalles,
    largoTotalM: detalleCalles.reduce((suma, c) => suma + c.largoM, 0),
    periodos: [...new Set(detalleCalles.map((c) => c.periodo))],
    zonasSensibles: calcularZonasSensibles(zonasSensibles, calles, proyeccion),
  };
}
