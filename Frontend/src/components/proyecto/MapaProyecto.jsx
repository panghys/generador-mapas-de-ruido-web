import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { socket } from "../config/socket.js";
import booleanWithin from "@turf/boolean-within";
import buffer from "@turf/buffer";
import { lineString, point, polygon as turfPolygon } from "@turf/helpers";
import EstadoBadge from "./EstadoBadge";
import clientAxios from "../config/clienteAxios";
import CalleModal from "./CalleModal";
import InstruccionesMapaModal from "./InstruccionesMapaModal";
import { NIVELES_RUIDO, obtenerColorRuido } from "./nivelesRuido";
import CapaRuidoRaster from "./CapaRuidoRaster";
import ExportarMapaModal from "./ExportarMapaModal";
import MensajeModal from "./MensajeModal";
import { crearUrlVistaPrevia, descargarMapaRuido, generarMapaRuido } from "./exportarMapaRuido";
import { describirCalleParaInforme, TIPOS_ZONA_SENSIBLE } from "./estadisticasRuido";
import { obtenerNivelEmisionCalle, obtenerBandasCalle } from "./ruidoPropagacion";
import { calcularNivelEmision25, NOMBRE_MODELO, MODELO_RLS90 } from "./modeloRuido";
import {
  crearIconoZonaSensible,
  crearIdZonaSensible,
  normalizarZonasSensibles,
  serializarZonasSensibles,
} from "./zonasSensibles";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import "@geoman-io/leaflet-geoman-free";
import ColaboradoresModal from "./ColaboradoresModal.jsx";
import PanelActividad from "./PanelActividad.jsx";

function obtenerUsuarioActual() {
  try {
    const token = localStorage.getItem("token");
    if (!token) return { id: 0, name: "Colaborador" };
    const payload = JSON.parse(atob(token.split(".")[1]));
    return {
      id: payload.id,
      name: payload.name || payload.nombre || payload.mail || "Colaborador",
      mail: payload.mail || "",
    };
  } catch {
    return { id: 0, name: "Colaborador" };
  }
}

const layerALineString = (layer) => {
  const latlngs = layer.getLatLngs();
  return {
    type: "LineString",
    coordinates: latlngs.map((p) => [p.lng, p.lat]),
  };
};

const lineStringALatLngs = (geojson) => {
  if (!geojson?.coordinates) return [];
  return geojson.coordinates.map(([lng, lat]) => [lat, lng]);
};

const layerAPolygon = (layer) => {
  const anillo = layer.getLatLngs()[0];
  const coords = anillo.map((p) => [p.lng, p.lat]);

  const primero = coords[0];
  const ultimo = coords[coords.length - 1];
  if (primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
    coords.push(primero);
  }

  return { type: "Polygon", coordinates: [coords] };
};

const polygonALatLngs = (geojson) => {
  if (!geojson?.coordinates?.[0]) return [];
  return geojson.coordinates[0].map(([lng, lat]) => [lat, lng]);
};

const TOLERANCIA_BORDE_ZONA_METROS = 5;

const calleEstaDentroDeZona = (trazoGeoJSON, zonaGeoJSON) => {
  if (!zonaGeoJSON) return false;

  try {
    const linea = lineString(trazoGeoJSON.coordinates);
    const area = turfPolygon(zonaGeoJSON.coordinates);
    const areaConTolerancia = buffer(area, TOLERANCIA_BORDE_ZONA_METROS, { units: "meters" });
    return booleanWithin(linea, areaConTolerancia);
  } catch (err) {
    return false;
  }
};

const puntoEstaDentroDeZona = (lat, lng, zonaGeoJSON) => {
  if (!zonaGeoJSON?.coordinates) return false;

  try {
    const ubicacion = point([lng, lat]);
    const area = turfPolygon(zonaGeoJSON.coordinates);
    const areaConTolerancia = buffer(area, TOLERANCIA_BORDE_ZONA_METROS, { units: "meters" });
    return booleanWithin(ubicacion, areaConTolerancia);
  } catch (err) {
    return false;
  }
};

const limpiarComponenteCoordenada = (token) => {
  const match = token.trim().match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?$/i);
  if (!match) return null;

  let valor = Number(match[1]);
  if (Number.isNaN(valor)) return null;

  const direccion = match[2]?.toUpperCase();
  if (direccion === "S" || direccion === "W") valor = -Math.abs(valor);
  if (direccion === "N" || direccion === "E") valor = Math.abs(valor);

  return valor;
};

const parsearComoCoordenadas = (texto) => {
  const limpio = texto.trim().replace(/\s+/g, " ");
  if (!limpio) return null;

  const partes = limpio.includes(",")
    ? limpio.split(",").map((v) => v.trim())
    : limpio.split(" ");

  if (partes.length !== 2) return null;

  const lat = limpiarComponenteCoordenada(partes[0]);
  const lng = limpiarComponenteCoordenada(partes[1]);

  if (lat === null || lng === null) return null;

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { fueraDeRango: true };
  }

  return { lat, lng };
};

const estiloZona = {
  color: "#2dd4bf",
  weight: 2,
  fillColor: "#2dd4bf",
  fillOpacity: 0.15,
};

const construirFuentesRuido = (calles, modelo) =>
  calles
    .map((calle) => ({
      latlngs: calle.layer?.getLatLngs
        ? calle.layer.getLatLngs().map((punto) => [punto.lat, punto.lng])
        : [],
      nivel: obtenerNivelEmisionCalle(calle, modelo),
      bandasA: obtenerBandasCalle(calle, modelo),
      info: describirCalleParaInforme(calle),
    }))
    .filter((fuente) => fuente.latlngs.length >= 2 && Number.isFinite(fuente.nivel));

const PANE_SUPERFICIE_RUIDO = "superficieRuido";
const PANE_CALLES = "callesRuido";
const Z_INDEX_SUPERFICIE_RUIDO = 350;
const Z_INDEX_CALLES = 650;
const OPACIDAD_SUPERFICIE_RUIDO = 0.6;

const PESO_CALLE = 3;
const PESO_CALLE_SELECCIONADA = 5;
const INCREMENTO_BORDE_CALLE = 3;
const COLOR_BORDE_CALLE = "#111827";

const estiloCallePendiente = {
  color: "#facc15",
  weight: PESO_CALLE,
  dashArray: "8, 6",
  opacity: 1,
};

const estiloTemplineDibujo = {
  color: "#facc15",
  weight: 5,
  dashArray: "10, 6",
  opacity: 1,
};

const crearCalleDobleTrazo = (latlngs, estiloCentro = {}) => {
  const opcionesComunes = {
    pane: PANE_CALLES,
    lineCap: "round",
    lineJoin: "round",
    interactive: true,
    bubblingMouseEvents: false,
  };

  const borde = L.polyline(latlngs, {
    ...opcionesComunes,
    color: COLOR_BORDE_CALLE,
    weight: (estiloCentro.weight ?? PESO_CALLE) + INCREMENTO_BORDE_CALLE,
    opacity: 0.95,
  });

  const centro = L.polyline(latlngs, {
    ...opcionesComunes,
    color: estiloCentro.color ?? "#FF0000",
    weight: estiloCentro.weight ?? PESO_CALLE,
    dashArray: estiloCentro.dashArray ?? null,
    opacity: estiloCentro.opacity ?? 1,
  });

  const grupo = L.featureGroup([borde, centro]);

  grupo.setStyle = (estilo = {}) => {
    const cambiosCentro = {};
    if (estilo.color !== undefined) cambiosCentro.color = estilo.color;
    if (estilo.dashArray !== undefined) cambiosCentro.dashArray = estilo.dashArray;
    if (estilo.opacity !== undefined) cambiosCentro.opacity = estilo.opacity;
    if (estilo.weight !== undefined) {
      cambiosCentro.weight = estilo.weight;
      borde.setStyle({ weight: estilo.weight + INCREMENTO_BORDE_CALLE });
    }
    centro.setStyle(cambiosCentro);
    return grupo;
  };
  grupo.getLatLngs = () => centro.getLatLngs();

  return grupo;
};

const VISTA_INICIAL_SIN_ZONA = { centro: [-35.6751, -71.543], zoom: 4 };

const TIPO_MARCADOR_INICIAL = "colegio";

const MapaProyecto = () => {
  const usuarioActual = obtenerUsuarioActual();
  const [modalColaboradoresAbierto, setModalColaboradoresAbierto] = useState(false);
  const [panelActividadAbierto, setPanelActividadAbierto] = useState(false);
  const [usuariosConectados, setUsuariosConectados] = useState([]);
  const [actividades, setActividades] = useState([]);
  const [, setBloqueos] = useState([]);
  const bloqueosRef = useRef([]);
  const socketRoomRef = useRef(null);
  const socketCleanupTimerRef = useRef(null);
  const calleBloqueoSolicitadoRef = useRef(null);
  const cargasCallesRef = useRef(new Map());

  const navigate = useNavigate();
  const { id: proyectoId } = useParams();

  // Siempre se carga el proyecto desde el servidor para evitar usar datos
  // obsoletos guardados en location.state al recargar la página.
  const [proyecto, setProyecto] = useState(null);
  const proyectoRef = useRef(proyecto);
  proyectoRef.current = proyecto;
  const esPropietario = Boolean(
    proyecto &&
      ((proyecto.usuario_id != null && String(proyecto.usuario_id) === String(usuarioActual.id)) ||
        proyecto.miRol === "propietario")
  );
  const [cargandoProyecto, setCargandoProyecto] = useState(true);
  const [cargandoCalles, setCargandoCalles] = useState(false);

  const [calles, setCalles] = useState([]);
  const [errorCalles, setErrorCalles] = useState("");
  const [marcadores, setMarcadores] = useState([]);

  const [delimitando, setDelimitando] = useState(null);
  const [coordenadas, setCoordenadas] = useState("");
  const [errorBusqueda, setErrorBusqueda] = useState("");
  const [buscando, setBuscando] = useState(false);

  const [trazoPendiente, setTrazoPendiente] = useState(null);

  const [modalCalleAbierto, setModalCalleAbierto] = useState(false);
  const [modalDatosIniciales, setModalDatosIniciales] = useState(null);
  const [errorGuardarCalle, setErrorGuardarCalle] = useState("");
  const [mostrarSuperficieRuido, setMostrarSuperficieRuido] = useState(true);
  const [exportando, setExportando] = useState(false);
  const [errorExportar, setErrorExportar] = useState("");
  const [vistaPrevia, setVistaPrevia] = useState(null);
  const [descargando, setDescargando] = useState(false);
  const [errorDescarga, setErrorDescarga] = useState("");
  const [horaInicio, setHoraInicio] = useState("08:00");
  const [horaFin, setHoraFin] = useState("18:00");
  const [errorRangoTiempo, setErrorRangoTiempo] = useState("");
  const [mensajeRangoTiempo, setMensajeRangoTiempo] = useState("");
  const [guardandoRangoTiempo, setGuardandoRangoTiempo] = useState(false);
  const urlVistaPreviaRef = useRef(null);

  const [editandoZona, setEditandoZona] = useState(false);

  const [tipoMarcador, setTipoMarcador] = useState(TIPO_MARCADOR_INICIAL);
  const [nombreMarcador, setNombreMarcador] = useState("");
  const [guardandoZonasSensibles, setGuardandoZonasSensibles] = useState(false);
  const [instruccionesAbiertas, setInstruccionesAbiertas] = useState(false);
  const [mensajeModal, setMensajeModal] = useState(null);

  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const zonaLayerRef = useRef(null);
  const resaltadoLayerRef = useRef(null);
  const superficieRuidoRef = useRef(null);

  const modoOcupadoRef = useRef(false);
  const marcadoresRef = useRef([]);
  const hoverHaloRef = useRef(null);
  const hoverTooltipRef = useRef(null);
  const callesRef = useRef([]);

  const modoOcupado =
    delimitando !== null || editandoZona || modalCalleAbierto || trazoPendiente !== null;

  const aplicarMarcadores = (siguientes) => {
    marcadoresRef.current = siguientes;
    setMarcadores(siguientes);
  };

  const guardarZonasSensiblesEnServidor = async (siguientes) => {
    const payload = serializarZonasSensibles(siguientes);
    const { data } = await clientAxios.put(`/proyectos/${proyectoId}`, {
      zonasSensibles: payload,
    });
    const guardadas = Array.isArray(data?.data?.zonasSensibles)
      ? data.data.zonasSensibles
      : payload;
    setProyecto((actual) => (actual ? { ...actual, zonasSensibles: guardadas } : actual));
    socket.emit("zonas_sensibles_actualizadas", {
      proyectoId,
      zonasSensibles: guardadas,
      usuario: usuarioActual,
    });
    return guardadas;
  };

  const sincronizarZonasSensiblesRemotas = (zonasEntrantes) => {
    const normalizadas = normalizarZonasSensibles(zonasEntrantes);
    setProyecto((actual) =>
      actual ? { ...actual, zonasSensibles: normalizadas } : actual
    );
    const map = mapInstance.current;
    if (!map) return;
    const existentesPorId = new Map(
      marcadoresRef.current.map((marcador) => [String(marcador.id), marcador])
    );

    const siguientes = normalizadas.map((datos) => {
      const existente = existentesPorId.get(String(datos.id));
      if (!existente) {
        const layer = L.marker([datos.lat, datos.lng], {
          icon: crearIconoZonaSensible(datos.tipo),
        }).addTo(map);
        registrarHoverMarcador(layer);
        return { ...datos, layer };
      }

      existentesPorId.delete(String(datos.id));
      existente.layer.setLatLng([datos.lat, datos.lng]);
      if (existente.tipo !== datos.tipo) {
        existente.layer.setIcon(crearIconoZonaSensible(datos.tipo));
      }
      return {
        ...existente,
        nombre: datos.nombre,
        tipo: datos.tipo,
        lat: datos.lat,
        lng: datos.lng,
        nombreAutomatico: datos.nombreAutomatico,
        numeroAuto: datos.numeroAuto,
      };
    });

    for (const retirado of existentesPorId.values()) {
      if (map.hasLayer(retirado.layer)) map.removeLayer(retirado.layer);
    }
    aplicarMarcadores(siguientes);
  };

  const liberarVistaPrevia = useCallback(() => {
    if (urlVistaPreviaRef.current) URL.revokeObjectURL(urlVistaPreviaRef.current);
    urlVistaPreviaRef.current = null;
  }, []);

  const cerrarVistaPrevia = useCallback(() => {
    liberarVistaPrevia();
    setVistaPrevia(null);
    setErrorDescarga("");
  }, [liberarVistaPrevia]);

  useEffect(() => liberarVistaPrevia, [liberarVistaPrevia]);

  const exportarMapa = async () => {
    setErrorExportar("");
    setExportando(true);
    try {
      const rangoTiempo =
        proyecto.horaInicio && proyecto.horaFin
          ? `${proyecto.horaInicio} a ${proyecto.horaFin}`
          : "";
      const resultado = await generarMapaRuido({
        nombre: proyecto.nombre,
        calles: construirFuentesRuido(calles, proyecto.modeloCalculo),
        zona: polygonALatLngs(proyecto.zona),
        zonasSensibles: serializarZonasSensibles(marcadores),
        modelo: proyecto.modeloCalculo,
        ubicacion: [proyecto.comuna, proyecto.region].filter(Boolean).join(", "),
        rangoTiempo,
      });
      const url = await crearUrlVistaPrevia(resultado);
      liberarVistaPrevia();
      urlVistaPreviaRef.current = url;
      setVistaPrevia({ url, ancho: resultado.ancho, alto: resultado.alto, resultado });
    } catch (error) {
      setErrorExportar(error.message || "No se pudo exportar el mapa.");
    } finally {
      setExportando(false);
    }
  };

  const aplicarRangoTiempo = async () => {
    const inicio = horaInicio.trim();
    const fin = horaFin.trim();
    setMensajeRangoTiempo("");
    setErrorRangoTiempo("");

    if (!inicio || !fin) {
      setErrorRangoTiempo("Debes seleccionar una hora de inicio y una hora de término.");
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(inicio) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(fin)) {
      setErrorRangoTiempo("El rango de tiempo debe usar horas válidas en formato HH:MM.");
      return;
    }
    if (inicio >= fin) {
      setErrorRangoTiempo("El rango de tiempo no es válido: la hora de inicio debe ser anterior a la hora de término.");
      return;
    }

    setGuardandoRangoTiempo(true);
    try {
      const { data } = await clientAxios.put(`/proyectos/${proyectoId}`, {
        horaInicio: inicio,
        horaFin: fin,
      });
      setProyecto((actual) => ({
        ...actual,
        horaInicio: data.data.horaInicio,
        horaFin: data.data.horaFin,
      }));
      setMensajeRangoTiempo(`Rango de tiempo aplicado: ${inicio} a ${fin}`);
    } catch (err) {
      setErrorRangoTiempo(
        err.response?.data?.error || "No se pudo guardar el rango de tiempo. Intenta nuevamente."
      );
    } finally {
      setGuardandoRangoTiempo(false);
    }
  };

  const descargarVistaPrevia = async (formato = "png") => {
    if (!vistaPrevia) return;
    setErrorDescarga("");
    setDescargando(true);
    try {
      await descargarMapaRuido(vistaPrevia.resultado, formato);
    } catch (error) {
      setErrorDescarga(error.message || "No se pudo descargar el archivo.");
    } finally {
      setDescargando(false);
    }
  };

  const hayTraficoRegistrado = calles.some(
    (calle) =>
      Number(calle.trafico_vehiculos_pequenos) +
        Number(calle.trafico_vehiculos_medianos) +
        Number(calle.trafico_vehiculos_grandes) +
        Number(calle.trafico_motocicletas || 0) >
      0
  );

  useEffect(() => {
    modoOcupadoRef.current = modoOcupado;
  }, [modoOcupado]);

  useEffect(() => {
    callesRef.current = calles;
  }, [calles]);

  useEffect(() => {
    if (!proyectoId) return undefined;
    const usuario = obtenerUsuarioActual();
    const proyectoIdActual = String(proyectoId);
    const usuarioIdActual = String(usuarioActual.id);

    const alActualizarPresencia = (usuarios) => {
      setUsuariosConectados(Array.isArray(usuarios) ? usuarios : []);
    };

    const alRecibirActividad = (nuevoEvento) => {
      setActividades((prev) => {
        if (nuevoEvento?.id != null && prev.some((item) => item.id === nuevoEvento.id)) {
          return prev;
        }
        return [nuevoEvento, ...prev].slice(0, 20);
      });
    };

    const alRecibirBloqueos = (lista) => {
      const listaSegura = Array.isArray(lista) ? lista : [];
      bloqueosRef.current = listaSegura;
      setBloqueos(listaSegura);
    };

    const alBloquearCalle = (bloqueo) => {
      setBloqueos((actuales) => {
        const siguientes = [
          ...actuales.filter((actual) => String(actual.calleId) !== String(bloqueo.calleId)),
          bloqueo,
        ];
        bloqueosRef.current = siguientes;
        return siguientes;
      });
      if (String(calleBloqueoSolicitadoRef.current) === String(bloqueo.calleId)) {
        calleBloqueoSolicitadoRef.current = null;
      }
    };

    const alLiberarCalle = ({ calleId }) => {
      setBloqueos((actuales) => {
        const siguientes = actuales.filter((bloqueo) => String(bloqueo.calleId) !== String(calleId));
        bloqueosRef.current = siguientes;
        return siguientes;
      });
    };

    const alRechazarBloqueo = ({ calleId, bloqueadoPor }) => {
      if (String(calleBloqueoSolicitadoRef.current) !== String(calleId)) return;
      calleBloqueoSolicitadoRef.current = null;
      const calleActual = callesRef.current.find((calle) => String(calle.id) === String(calleId));
      calleActual?.layer.setStyle({ weight: PESO_CALLE });
      if (resaltadoLayerRef.current && mapInstance.current) {
        mapInstance.current.removeLayer(resaltadoLayerRef.current);
      }
      resaltadoLayerRef.current = null;
      setModalCalleAbierto(false);
      setModalDatosIniciales(null);
      setMensajeModal({
        titulo: "Calle en edición",
        mensaje: `Esta calle está siendo editada actualmente por ${bloqueadoPor}. Espera a que termine para modificarla.`,
      });
    };

    const alSincronizarCalle = ({ accion, data }) => {
      if (!data?.id) return;

      if (accion === "eliminar" || accion === "eliminada") {
        const calleExistente = callesRef.current.find((calle) => String(calle.id) === String(data.id));
        if (calleExistente && mapInstance.current?.hasLayer(calleExistente.layer)) {
          mapInstance.current.removeLayer(calleExistente.layer);
        }
        setCalles((actuales) => actuales.filter((calle) => String(calle.id) !== String(data.id)));
        return;
      }

      if (accion !== "crear" && accion !== "actualizar") return;

      const calleExistente = callesRef.current.find((calle) => String(calle.id) === String(data.id));
      const datosCalle = { ...calleExistente, ...data };
      const nivelRuido =
        data.nivelRuidoCalculado ??
        calcularNivelEmision25(datosCalle, proyectoRef.current?.modeloCalculo);

      let layer = calleExistente?.layer;
      if (!layer || data.trazo_calle) {
        if (calleExistente && layer && mapInstance.current?.hasLayer(layer)) {
          mapInstance.current.removeLayer(layer);
        }
        layer = crearCalleDobleTrazo(lineStringALatLngs(datosCalle.trazo_calle), {
          color: nivelRuido > 0 ? obtenerColorRuido(nivelRuido).color : datosCalle.color_asignado || "#FF0000",
          weight: PESO_CALLE,
        });
        if (mapInstance.current) layer.addTo(mapInstance.current);
        layer.on("click", () => abrirModalParaEditarPorId(data.id));
        registrarHoverCalle(layer, data.id);
      } else {
        layer.setStyle({
          color: nivelRuido > 0 ? obtenerColorRuido(nivelRuido).color : datosCalle.color_asignado || "#FF0000",
          weight: PESO_CALLE,
        });
      }

      const calleSincronizada = { ...datosCalle, nivelRuidoCalculado: nivelRuido, layer };
      setCalles((actuales) => {
        const existe = actuales.some((calle) => String(calle.id) === String(data.id));
        return existe
          ? actuales.map((calle) => (String(calle.id) === String(data.id) ? calleSincronizada : calle))
          : [...actuales, calleSincronizada];
      });
    };

    const alRecibirZonasSensibles = ({ zonasSensibles }) => {
      sincronizarZonasSensiblesRemotas(zonasSensibles);
    };

    socket.on("actualizar_presencia", alActualizarPresencia);
    socket.on("nueva_actividad", alRecibirActividad);
    socket.on("estado_bloqueos", alRecibirBloqueos);
    socket.on("calle_bloqueada", alBloquearCalle);
    socket.on("calle_liberada", alLiberarCalle);
    socket.on("bloqueo_rechazado", alRechazarBloqueo);
    socket.on("calle_sincronizada", alSincronizarCalle);
    socket.on("zonas_sensibles_sincronizadas", alRecibirZonasSensibles);

    if (socketCleanupTimerRef.current !== null) {
      clearTimeout(socketCleanupTimerRef.current);
      socketCleanupTimerRef.current = null;
    }

    const salaActual = socketRoomRef.current;
    const mismaSala =
      salaActual?.proyectoId === proyectoIdActual && salaActual?.usuarioId === usuarioIdActual;

    if (salaActual && !mismaSala) {
      socket.emit("salir_proyecto", { proyectoId: salaActual.proyectoId });
      socketRoomRef.current = null;
      bloqueosRef.current = [];
      setBloqueos([]);
      setUsuariosConectados([]);
    }

    socket.connect();

    if (!mismaSala) {
      socketRoomRef.current = { proyectoId: proyectoIdActual, usuarioId: usuarioIdActual };
      socket.emit("unirse_proyecto", { proyectoId, usuario });
    }

    return () => {
      socket.off("actualizar_presencia", alActualizarPresencia);
      socket.off("nueva_actividad", alRecibirActividad);
      socket.off("estado_bloqueos", alRecibirBloqueos);
      socket.off("calle_bloqueada", alBloquearCalle);
      socket.off("calle_liberada", alLiberarCalle);
      socket.off("bloqueo_rechazado", alRechazarBloqueo);
      socket.off("calle_sincronizada", alSincronizarCalle);
      socket.off("zonas_sensibles_sincronizadas", alRecibirZonasSensibles);

      socketCleanupTimerRef.current = setTimeout(() => {
        socketCleanupTimerRef.current = null;
        const salaPendiente = socketRoomRef.current;
        if (
          salaPendiente?.proyectoId !== proyectoIdActual ||
          salaPendiente?.usuarioId !== usuarioIdActual
        )
          return;
        socket.emit("salir_proyecto", { proyectoId: proyectoIdActual });
        socket.disconnect();
        socketRoomRef.current = null;
        bloqueosRef.current = [];
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectoId, usuarioActual.id]);

  useEffect(() => {
    if (!proyecto) return;
    setHoraInicio(proyecto.horaInicio || "08:00");
    setHoraFin(proyecto.horaFin || "18:00");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyecto?.id, proyecto?.horaInicio, proyecto?.horaFin]);

  useEffect(() => {
    let activo = true;

    if (!proyectoId) {
      setCargandoProyecto(false);
      return () => {
        activo = false;
      };
    }

    setCargandoProyecto(true);
    setProyecto(null);

    clientAxios
      .get(`/proyectos/${proyectoId}`)
      .then(({ data }) => {
        if (activo) setProyecto(data.data);
      })
      .catch(() => {
        if (activo) setProyecto(null);
      })
      .finally(() => {
        if (activo) setCargandoProyecto(false);
      });

    return () => {
      activo = false;
    };
  }, [proyectoId]);

  useEffect(() => {
    if (!mapRef.current || !proyectoId || !proyecto || String(proyecto.id) !== String(proyectoId)) return;

    let activo = true;
    const vistaInicial = proyecto.zona ? null : VISTA_INICIAL_SIN_ZONA;

    const map = vistaInicial
      ? L.map(mapRef.current).setView(vistaInicial.centro, vistaInicial.zoom)
      : L.map(mapRef.current).setView([0, 0], 2);

    mapInstance.current = map;

    const paneSuperficie = map.createPane(PANE_SUPERFICIE_RUIDO);
    paneSuperficie.style.zIndex = String(Z_INDEX_SUPERFICIE_RUIDO);
    paneSuperficie.style.pointerEvents = "none";
    const paneCalles = map.createPane(PANE_CALLES);
    paneCalles.style.zIndex = String(Z_INDEX_CALLES);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      crossOrigin: true,
    }).addTo(map);

    if (proyecto.zona) {
      const capaZona = L.polygon(polygonALatLngs(proyecto.zona), estiloZona).addTo(map);
      zonaLayerRef.current = capaZona;
      map.fitBounds(capaZona.getBounds(), { padding: [30, 30] });
    }

    const marcadoresCargados = normalizarZonasSensibles(proyecto.zonasSensibles).map((datos) => {
      const layer = L.marker([datos.lat, datos.lng], {
        icon: crearIconoZonaSensible(datos.tipo),
      }).addTo(map);
      registrarHoverMarcador(layer);
      return { ...datos, layer };
    });
    aplicarMarcadores(marcadoresCargados);

    setCargandoCalles(true);

    let solicitudCalles = cargasCallesRef.current.get(String(proyectoId));
    if (!solicitudCalles) {
      solicitudCalles = clientAxios.get(`/proyectos/${proyectoId}/calles`);
      cargasCallesRef.current.set(String(proyectoId), solicitudCalles);
      const limpiarSolicitud = () => {
        if (cargasCallesRef.current.get(String(proyectoId)) === solicitudCalles) {
          cargasCallesRef.current.delete(String(proyectoId));
        }
      };
      solicitudCalles.then(limpiarSolicitud, limpiarSolicitud);
    }

    solicitudCalles
      .then(({ data }) => {
        if (!activo) return;
        const cargadas = data.data.map((calleDb) => {
          const nivelRuido = calcularNivelEmision25(calleDb, proyecto.modeloCalculo);
          const layer = crearCalleDobleTrazo(lineStringALatLngs(calleDb.trazo_calle), {
            color: nivelRuido > 0 ? obtenerColorRuido(nivelRuido).color : calleDb.color_asignado || "#FF0000",
            weight: PESO_CALLE,
          }).addTo(map);

          const calleObj = { ...calleDb, nivelRuidoCalculado: nivelRuido, layer };
          layer.on("click", () => abrirModalParaEditarPorId(calleObj.id));
          registrarHoverCalle(layer, calleObj.id);
          return calleObj;
        });

        setCalles(cargadas);
        setErrorCalles("");
      })
      .catch((error) => {
        if (!activo) return;
        setErrorCalles(error.response?.data?.error || "No se pudieron cargar las calles del proyecto.");
      })
      .finally(() => {
        if (activo) setCargandoCalles(false);
      });

    return () => {
      activo = false;
      map.remove();
      mapInstance.current = null;
      zonaLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyectoId, proyecto?.id]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;
    if (!mostrarSuperficieRuido || !proyecto?.zona || calles.length === 0) return;

    const fuentes = construirFuentesRuido(calles, proyecto.modeloCalculo);
    if (fuentes.length === 0) return;

    const capa = new CapaRuidoRaster(
      { calles: fuentes, zona: polygonALatLngs(proyecto.zona) },
      { pane: PANE_SUPERFICIE_RUIDO, opacidad: OPACIDAD_SUPERFICIE_RUIDO }
    ).addTo(map);
    superficieRuidoRef.current = capa;

    return () => {
      if (map.hasLayer(capa)) map.removeLayer(capa);
      if (superficieRuidoRef.current === capa) superficieRuidoRef.current = null;
    };
  }, [calles, proyecto?.zona, proyecto?.modeloCalculo, mostrarSuperficieRuido]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    if (delimitando === "area") {
      map.pm.enableDraw("Polygon");
    } else if (delimitando === "calle") {
      map.pm.setGlobalOptions({ finishOnEnter: true });
      map.pm.enableDraw("Line", {
        finishOn: "dblclick",
        templineStyle: estiloTemplineDibujo,
        hintlineStyle: { color: "#facc15", dashArray: "6, 6" },
      });
    } else if (delimitando === "mark") {
      map.pm.enableDraw("Marker");
    } else {
      map.pm.disableDraw();
    }
  }, [delimitando]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    const dibujoTerminado = (e) => {
      if (e.shape === "Line") {
        const layer = e.layer;
        const trazo = layerALineString(layer);

        if (!proyecto.zona) {
          layer.remove();
          setMensajeModal({
            titulo: "Falta la zona",
            mensaje: "Primero debes delimitar la zona del proyecto antes de trazar calles.",
          });
          setDelimitando(null);
          return;
        }

        if (!calleEstaDentroDeZona(trazo, proyecto.zona)) {
          layer.remove();
          setMensajeModal({
            titulo: "Calle fuera de la zona",
            mensaje: "La calle debe estar dentro del perímetro delimitado del proyecto.",
          });
          setDelimitando(null);
          return;
        }

        const latlngsTrazo = layer.getLatLngs().map((punto) => [punto.lat, punto.lng]);
        layer.remove();
        const capaPendiente = crearCalleDobleTrazo(latlngsTrazo, estiloCallePendiente).addTo(map);

        setTrazoPendiente({ layer: capaPendiente, trazoGeoJSON: trazo });
        setDelimitando(null);
        return;
      }

      if (e.shape === "Polygon") {
        guardarZona(e.layer);
      }

      if (e.shape === "Marker") {
        const marcador = e.layer;

        if (!proyecto.zona) {
          marcador.remove();
          setMensajeModal({
            titulo: "Falta la zona",
            mensaje: "Primero debes delimitar la zona del proyecto antes de añadir zonas sensibles.",
          });
          setDelimitando(null);
          return;
        }

        const posicion = marcador.getLatLng();
        if (!puntoEstaDentroDeZona(posicion.lat, posicion.lng, proyecto.zona)) {
          marcador.remove();
          setMensajeModal({
            titulo: "Zona sensible fuera del proyecto",
            mensaje: "La zona sensible debe ubicarse dentro del perímetro delimitado del proyecto.",
          });
          setDelimitando(null);
          return;
        }

        marcador.setIcon(crearIconoZonaSensible(tipoMarcador));
        registrarHoverMarcador(marcador);

        const nombrePersonalizado = nombreMarcador.trim();
        const actuales = marcadoresRef.current;
        const auto = nombrePersonalizado ? null : generarNombreMarcador(tipoMarcador, actuales);
        const nombre = nombrePersonalizado || auto.nombre;
        const nuevo = {
          id: crearIdZonaSensible(),
          layer: marcador,
          tipo: tipoMarcador,
          nombre,
          nombreAutomatico: !nombrePersonalizado,
          numeroAuto: auto?.numero ?? null,
        };
        const siguientes = [...actuales, nuevo];

        setNombreMarcador("");
        setGuardandoZonasSensibles(true);
        guardarZonasSensiblesEnServidor(siguientes)
          .then(() => {
            aplicarMarcadores(siguientes);
          })
          .catch((error) => {
            if (mapInstance.current?.hasLayer(marcador)) {
              mapInstance.current.removeLayer(marcador);
            }
            setMensajeModal({
              titulo: "No se pudo guardar la zona sensible",
              mensaje:
                error.response?.data?.error ||
                "Ocurrió un error al guardar la zona sensible. Intenta nuevamente.",
            });
          })
          .finally(() => setGuardandoZonasSensibles(false));
      }

      setDelimitando(null);
    };

    map.on("pm:create", dibujoTerminado);
    return () => map.off("pm:create", dibujoTerminado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoMarcador, nombreMarcador, proyecto]);

  const guardarZona = async (layer) => {
    const geojson = layerAPolygon(layer);

    try {
      const { data } = await clientAxios.put(`/proyectos/${proyectoId}`, { zona: geojson });
      setProyecto((actual) => ({ ...actual, zona: data.data.zona }));
      zonaLayerRef.current = layer;
    } catch (err) {
      layer.remove();
    }
  };

  const editarZona = () => {
    if (!zonaLayerRef.current) return;
    zonaLayerRef.current.pm.enable();
    setEditandoZona(true);
  };

  const guardarEdicionZona = async () => {
    if (!zonaLayerRef.current) return;

    const geojson = layerAPolygon(zonaLayerRef.current);

    try {
      const { data } = await clientAxios.put(`/proyectos/${proyectoId}`, { zona: geojson });
      setProyecto((actual) => ({ ...actual, zona: data.data.zona }));
      zonaLayerRef.current.pm.disable();
      setEditandoZona(false);
    } catch (err) {
      return;
    }
  };

  const cancelarEdicionZona = () => {
    if (!zonaLayerRef.current || !proyecto?.zona) return;

    zonaLayerRef.current.pm.disable();
    mapInstance.current.removeLayer(zonaLayerRef.current);

    const capaOriginal = L.polygon(polygonALatLngs(proyecto.zona), estiloZona).addTo(mapInstance.current);
    zonaLayerRef.current = capaOriginal;

    setEditandoZona(false);
  };

  const borrarZona = async () => {
    if (!zonaLayerRef.current) return;

    try {
      await clientAxios.put(`/proyectos/${proyectoId}`, { zona: null, zonasSensibles: [] });
      mapInstance.current.removeLayer(zonaLayerRef.current);
      zonaLayerRef.current = null;
      callesRef.current.forEach((calle) => mapInstance.current.removeLayer(calle.layer));
      quitarResaltadoCalle();
      setCalles([]);
      quitarHover();
      marcadoresRef.current.forEach((marcador) => {
        if (mapInstance.current?.hasLayer(marcador.layer)) {
          mapInstance.current.removeLayer(marcador.layer);
        }
      });
      aplicarMarcadores([]);
      setProyecto((actual) => ({ ...actual, zona: null, zonasSensibles: [] }));
      socket.emit("zonas_sensibles_actualizadas", {
        proyectoId,
        zonasSensibles: [],
        usuario: usuarioActual,
      });
    } catch (err) {
      setMensajeModal({
        titulo: "No se pudo borrar la zona",
        mensaje: err.response?.data?.error || "Ocurrió un error al borrar la zona. Intenta nuevamente.",
      });
    }
  };

  const pedirBorrarMarcador = (marcador) => {
    setMensajeModal({
      titulo: "Eliminar zona sensible",
      mensaje: "¿Deseas eliminar esta zona sensible del mapa?",
      textoConfirmar: "Eliminar zona sensible",
      onConfirmar: async () => {
        if (guardandoZonasSensibles) return;
        const actuales = marcadoresRef.current;
        const objetivo =
          actuales.find((actual) => String(actual.id) === String(marcador.id)) || marcador;
        const siguientes = actuales.filter(
          (actual) => String(actual.id) !== String(objetivo.id)
        );
        setGuardandoZonasSensibles(true);
        try {
          await guardarZonasSensiblesEnServidor(siguientes);
          quitarHover();
          if (mapInstance.current?.hasLayer(objetivo.layer)) {
            mapInstance.current.removeLayer(objetivo.layer);
          }
          aplicarMarcadores(siguientes);
        } catch (error) {
          setMensajeModal({
            titulo: "No se pudo eliminar la zona sensible",
            mensaje:
              error.response?.data?.error ||
              "Ocurrió un error al eliminar la zona sensible. Intenta nuevamente.",
          });
        } finally {
          setGuardandoZonasSensibles(false);
        }
      },
    });
  };

  const pedirBorrarZona = () => {
    if (!zonaLayerRef.current) return;
    setMensajeModal({
      titulo: "Borrar zona",
      mensaje: "Borrar la zona borrará todas las calles, ¿continuar?",
      textoConfirmar: "Borrar zona",
      onConfirmar: borrarZona,
    });
  };

  const centrarEnZona = () => {
    if (!zonaLayerRef.current || !mapInstance.current) return;
    mapInstance.current.flyToBounds(zonaLayerRef.current.getBounds(), {
      padding: [40, 40],
      duration: 1,
    });
  };

  useEffect(() => {
    marcadoresRef.current = marcadores;
  }, [marcadores]);

  const quitarHover = () => {
    const map = mapInstance.current;
    if (hoverHaloRef.current && map) map.removeLayer(hoverHaloRef.current);
    hoverHaloRef.current = null;
    if (hoverTooltipRef.current && map) map.removeLayer(hoverTooltipRef.current);
    hoverTooltipRef.current = null;
    document
      .querySelectorAll(".marcador-hover")
      .forEach((el) => el.classList.remove("marcador-hover"));
  };

  const mostrarTooltipHover = (latlng, texto) => {
    const map = mapInstance.current;
    if (!map) return;
    if (!hoverTooltipRef.current) {
      hoverTooltipRef.current = L.tooltip({
        direction: "top",
        offset: [0, -8],
        opacity: 0.95,
        className: "tooltip-hover-mapa",
      })
        .setLatLng(latlng)
        .setContent(texto)
        .addTo(map);
    } else {
      hoverTooltipRef.current.setLatLng(latlng).setContent(texto);
    }
  };

  const registrarHoverCalle = (layer, calleId) => {
    layer.on("mouseover", (e) => {
      const map = mapInstance.current;
      if (!map || modoOcupadoRef.current) return;
      quitarHover();
      hoverHaloRef.current = L.polyline(layer.getLatLngs(), {
        pane: PANE_CALLES,
        color: "#facc15",
        weight: 14,
        opacity: 0.85,
        lineCap: "round",
        lineJoin: "round",
        interactive: false,
      }).addTo(map);
      hoverHaloRef.current.bringToBack();
      const calle = callesRef.current.find((c) => c.id === calleId);
      mostrarTooltipHover(e.latlng, calle?.nombre_calle || "Calle sin nombre");
    });
    layer.on("mousemove", (e) => {
      if (hoverTooltipRef.current) hoverTooltipRef.current.setLatLng(e.latlng);
    });
    layer.on("mouseout", quitarHover);
  };

  const registrarHoverMarcador = (marcador) => {
    marcador.on("mouseover", () => {
      if (modoOcupadoRef.current) return;
      quitarHover();
      marcador.getElement()?.classList.add("marcador-hover");
      const registro = marcadoresRef.current.find((m) => m.layer === marcador);
      mostrarTooltipHover(
        marcador.getLatLng(),
        registro ? `${TIPOS_ZONA_SENSIBLE[registro.tipo].etiqueta}: ${registro.nombre}` : "Marcador"
      );
    });
    marcador.on("mouseout", quitarHover);
  };

  const quitarResaltadoCalle = () => {
    if (resaltadoLayerRef.current && mapInstance.current) {
      mapInstance.current.removeLayer(resaltadoLayerRef.current);
    }
    resaltadoLayerRef.current = null;
  };

  const abrirModalParaEditarPorId = useCallback(
    (calleId) => {
      if (modoOcupadoRef.current) return;

      const calleActual = callesRef.current.find((c) => c.id === calleId);
      if (!calleActual) return;

      const usuario = obtenerUsuarioActual();
      const bloqueo = bloqueosRef.current.find(
        (actual) =>
          String(actual.calleId) === String(calleActual.id) &&
          String(actual.usuarioId) !== String(usuario.id)
      );

      if (bloqueo) {
        setMensajeModal({
          titulo: "Calle en edición",
          mensaje: `Esta calle está siendo editada actualmente por ${bloqueo.usuarioNombre}. Espera a que termine para modificarla.`,
        });
        return;
      }

      calleBloqueoSolicitadoRef.current = calleActual.id;
      socket.emit("bloquear_calle", {
        proyectoId,
        calleId: calleActual.id,
        usuario,
        nombreCalle: calleActual.nombre_calle || "calle",
      });

      if (resaltadoLayerRef.current && mapInstance.current) {
        mapInstance.current.removeLayer(resaltadoLayerRef.current);
      }
      resaltadoLayerRef.current = null;

      if (mapInstance.current) {
        const halo = L.polyline(calleActual.layer.getLatLngs(), {
          pane: PANE_CALLES,
          color: "#ffffff",
          weight: 14,
          opacity: 0.7,
          interactive: false,
        }).addTo(mapInstance.current);
        halo.bringToBack();
        calleActual.layer.bringToFront();
        resaltadoLayerRef.current = halo;
      }

      calleActual.layer.setStyle({ weight: PESO_CALLE_SELECCIONADA });

      setModalDatosIniciales(calleActual);
      setModalCalleAbierto(true);
    },
    [proyectoId]
  );

  const abrirModalParaGuardarTrazo = () => {
    if (!trazoPendiente) return;
    setModalDatosIniciales(null);
    setModalCalleAbierto(true);
  };

  const cancelarTrazoPendiente = () => {
    if (!trazoPendiente) return;
    trazoPendiente.layer.remove();
    setTrazoPendiente(null);
  };

  const guardarCalleDesdeModal = async (datos) => {
    setErrorGuardarCalle("");
    try {
      if (modalDatosIniciales?.id) {
        const { data } = await clientAxios.put(
          `/proyectos/${proyectoId}/calles/${modalDatosIniciales.id}`,
          datos
        );

        const nivelRuido = data.data.nivelRuidoCalculado;
        const colorAutomatico = nivelRuido > 0 ? obtenerColorRuido(nivelRuido).color : "#FF0000";

        modalDatosIniciales.layer.setStyle({
          color: colorAutomatico,
          weight: PESO_CALLE,
        });
        quitarResaltadoCalle();

        setCalles((actuales) =>
          actuales.map((c) => (c.id === modalDatosIniciales.id ? { ...c, ...data.data } : c))
        );

        socket.emit("calle_actualizada", {
          proyectoId,
          accion: "actualizar",
          data: data.data,
          usuario: usuarioActual,
        });
        socket.emit("liberar_calle", { proyectoId, calleId: modalDatosIniciales.id });
        calleBloqueoSolicitadoRef.current = null;
      } else {
        const layer = trazoPendiente.layer;

        const { data } = await clientAxios.post(`/proyectos/${proyectoId}/calles`, {
          ...datos,
          trazo_calle: trazoPendiente.trazoGeoJSON,
        });

        const nivelRuido = data.data.nivelRuidoCalculado;
        const colorAutomatico = nivelRuido > 0 ? obtenerColorRuido(nivelRuido).color : "#FF0000";

        layer.setStyle({
          color: colorAutomatico,
          weight: PESO_CALLE,
          dashArray: null,
          opacity: 1,
        });

        const nuevaCalle = { ...data.data, layer };
        layer.on("click", () => abrirModalParaEditarPorId(nuevaCalle.id));
        registrarHoverCalle(layer, nuevaCalle.id);

        setCalles((actuales) => [...actuales, nuevaCalle]);

        socket.emit("calle_actualizada", {
          proyectoId,
          accion: "crear",
          data: data.data,
          usuario: usuarioActual,
        });

        setTrazoPendiente(null);
      }

      setModalCalleAbierto(false);
      setModalDatosIniciales(null);
    } catch (err) {
      setErrorGuardarCalle(
        err.response?.data?.error || "No se pudo guardar la calle. Verifica los datos e intenta nuevamente."
      );
    }
  };

  const cancelarModalCalle = () => {
    if (!modalDatosIniciales) {
      cancelarTrazoPendiente();
    } else {
      modalDatosIniciales.layer.setStyle({ weight: PESO_CALLE });
      quitarResaltadoCalle();
      socket.emit("liberar_calle", { proyectoId, calleId: modalDatosIniciales.id });
      calleBloqueoSolicitadoRef.current = null;
    }

    setModalCalleAbierto(false);
    setModalDatosIniciales(null);
  };

  const eliminarCalleDesdeModal = async () => {
    if (!modalDatosIniciales?.id) return;

    setErrorGuardarCalle("");
    try {
      await clientAxios.delete(`/proyectos/${proyectoId}/calles/${modalDatosIniciales.id}`);
      quitarHover();
      mapInstance.current.removeLayer(modalDatosIniciales.layer);
      quitarResaltadoCalle();
      setCalles((actuales) => actuales.filter((c) => c.id !== modalDatosIniciales.id));

      socket.emit("liberar_calle", { proyectoId, calleId: modalDatosIniciales.id });
      socket.emit("calle_actualizada", {
        proyectoId,
        accion: "eliminada",
        data: {
          id: modalDatosIniciales.id,
          nombre_calle: modalDatosIniciales.nombre_calle,
        },
        usuario: usuarioActual,
      });
      calleBloqueoSolicitadoRef.current = null;

      setModalCalleAbierto(false);
      setModalDatosIniciales(null);
    } catch (err) {
      setErrorGuardarCalle(err.response?.data?.error || "No se pudo eliminar la calle.");
    }
  };

  // Genera el nombre automático sin mutar el contador global. La numeración se
  // calcula a partir de los marcadores existentes para evitar saltos cuando el
  // usuario solo cambia el tipo en el selector (antes cada cambio sumaba +1).
  const generarNombreMarcador = (tipo, actuales = marcadores) => {
    const usados = new Set(
      actuales
        .filter((m) => m.nombreAutomatico && m.tipo === tipo && Number.isFinite(m.numeroAuto))
        .map((m) => m.numeroAuto)
    );
    let numero = 1;
    while (usados.has(numero)) numero += 1;
    return { nombre: `${TIPOS_ZONA_SENSIBLE[tipo].etiqueta} ${numero}`, numero };
  };

  const cambiarTipoMarcador = async (marcador, tipo) => {
    if (marcador.tipo === tipo || guardandoZonasSensibles) return;
    const actuales = marcadoresRef.current;
    const actual = actuales.find((item) => String(item.id) === String(marcador.id)) || marcador;
    const auto = actual.nombreAutomatico ? generarNombreMarcador(tipo, actuales) : null;
    const actualizado = {
      ...actual,
      tipo,
      nombre: auto ? auto.nombre : actual.nombre,
      numeroAuto: auto ? auto.numero : actual.numeroAuto,
    };
    const siguientes = actuales.map((item) =>
      String(item.id) === String(actual.id) ? actualizado : item
    );

    setGuardandoZonasSensibles(true);
    try {
      await guardarZonasSensiblesEnServidor(siguientes);
      actual.layer.setIcon(crearIconoZonaSensible(tipo));
      aplicarMarcadores(siguientes);
    } catch (error) {
      setMensajeModal({
        titulo: "No se pudo actualizar la zona sensible",
        mensaje:
          error.response?.data?.error ||
          "Ocurrió un error al actualizar la zona sensible. Intenta nuevamente.",
      });
    } finally {
      setGuardandoZonasSensibles(false);
    }
  };

  const MENSAJE_FORMATO =
    'Formato inválido. Usa "Ciudad, País" (ej: Valdivia, Chile) o "Latitud, Longitud" (ej: -39.81, -73.24).';

  const esFormatoCiudadPais = (texto) => {
    const partes = texto.split(",").map((p) => p.trim());
    return partes.length === 2 && partes.every((p) => p.length > 0 && /\p{L}/u.test(p));
  };

  const buscarUbicacion = async () => {
    const texto = coordenadas.trim();
    if (!texto || buscando) return;

    const resultado = parsearComoCoordenadas(texto);

    if (resultado?.fueraDeRango) {
      setErrorBusqueda(
        "Coordenadas fuera de rango. La latitud debe estar entre -90 y 90, y la longitud entre -180 y 180."
      );
      return;
    }

    if (resultado) {
      setErrorBusqueda("");
      mapInstance.current?.flyTo([resultado.lat, resultado.lng], 13);
      return;
    }

    if (!esFormatoCiudadPais(texto)) {
      setErrorBusqueda(MENSAJE_FORMATO);
      return;
    }

    setBuscando(true);
    setErrorBusqueda("");

    try {
      const respuesta = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(texto)}`
      );

      if (!respuesta.ok) {
        throw new Error("network");
      }

      const resultados = await respuesta.json();

      if (!resultados.length) {
        setErrorBusqueda("No se encontró esa ciudad o país. Verifica el nombre e intenta de nuevo.");
        return;
      }

      const { lat, lon, boundingbox } = resultados[0];

      let esAreaGrande = false;

      if (Array.isArray(boundingbox) && boundingbox.length === 4) {
        const [south, north, west, east] = boundingbox.map(Number);
        const alturaGrados = Math.abs(north - south);
        const anchoGrados = Math.abs(east - west);

        if (Math.max(alturaGrados, anchoGrados) > 2) {
          esAreaGrande = true;
          mapInstance.current?.flyToBounds(
            [
              [south, west],
              [north, east],
            ],
            { padding: [40, 40], duration: 1 }
          );
        }
      }

      if (!esAreaGrande) {
        mapInstance.current?.flyTo([Number(lat), Number(lon)], 13);
      }
    } catch (err) {
      setErrorBusqueda("No se pudo conectar con el servicio de búsqueda. Intenta nuevamente.");
    } finally {
      setBuscando(false);
    }
  };

  if (cargandoProyecto) {
    return (
      <main className="min-h-screen bg-dash-bg px-6 py-12 text-dash-text">
        <p>Cargando proyecto...</p>
      </main>
    );
  }

  if (!proyecto) {
    return (
      <main className="min-h-screen bg-[#D1DDF2] px-6 py-12 text-[#052B59]">
        <p>Proyecto no encontrado.</p>
        <button onClick={() => navigate("/proyectos")} className="mt-4 text-sm text-[#155B91]">
          Volver a proyectos
        </button>
      </main>
    );
  }

  return (
    <main className="labacam-map-editor min-h-screen bg-[#F4F7FA] px-4 pt-8 pb-32 font-sans text-[#153C5B]">
      <div className="mx-auto w-full max-w-[1600px]">
        <div className="labacam-map-toolbar mb-6 flex items-center justify-between gap-3">
          <button
            onClick={() => navigate("/proyectos")}
            className="text-sm text-[#4B5563] hover:text-[#1C5DAC]"
          >
            ← Volver a proyectos
          </button>
          <div className="flex items-center gap-2">
            {esPropietario && (
              <button
                type="button"
                onClick={() => setModalColaboradoresAbierto(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors shadow-sm"
                title="Gestionar colaboradores"
              >
                <svg className="w-4 h-4 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                  />
                </svg>
                <span>Compartir</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPanelActividadAbierto((prev) => !prev)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shadow-sm ${
                panelActividadAbierto
                  ? "bg-indigo-600 border-indigo-500 text-white"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
              }`}
              title="Ver usuarios en línea y cambios en vivo"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>Actividad</span>
              <span className="bg-slate-900/80 px-1.5 py-0.5 rounded text-[10px] text-slate-300 border border-slate-700 font-mono">
                {usuariosConectados.length}
              </span>
            </button>
          </div>
        </div>

        <div className="labacam-map-heading mb-6">
          <div className="mb-2 flex items-center gap-3">
            <EstadoBadge estado={proyecto.estado} />
            <span className="text-xs text-[#4B5563]">Mapa con OpenStreetMap</span>
            <span className="rounded border border-[#1C5DAC]/40 bg-white/60 px-2 py-0.5 text-xs font-medium text-[#1C5DAC]">
              Modelo {NOMBRE_MODELO[proyecto.modeloCalculo] || NOMBRE_MODELO[MODELO_RLS90]}
            </span>
            {proyecto.horaInicio && proyecto.horaFin && (
              <span className="rounded border border-[#1C5DAC]/40 bg-white/60 px-2 py-0.5 text-xs font-medium text-[#1C5DAC]">
                Rango {proyecto.horaInicio} a {proyecto.horaFin}
              </span>
            )}
          </div>

          <h1 className="max-w-full break-words text-3xl font-semibold leading-tight [overflow-wrap:anywhere]">
            {proyecto.nombre}
          </h1>

          {(proyecto.comuna || proyecto.region) && (
            <p className="mt-2 text-sm text-[#4B5563]">
              {[proyecto.comuna, proyecto.region].filter(Boolean).join(", ")}
            </p>
          )}
        </div>

        <div className="labacam-map-workspace flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="labacam-map-search mb-3 flex gap-2">
              <input
                type="text"
                value={coordenadas}
                onChange={(e) => {
                  setCoordenadas(e.target.value);
                  setErrorBusqueda("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") buscarUbicacion();
                }}
                placeholder="Ej: Valdivia, Chile o -39.8142, -73.2459"
                className="flex-1 border border-slate-300 bg-white px-4 py-2.5 text-sm rounded-lg text-black outline-none placeholder:text-dash-text-soft focus:border-[#1C5DAC]"
              />

              <button
                onClick={buscarUbicacion}
                disabled={buscando}
                className="bg-[#1C5DAC] px-5 py-2.5 text-sm font-semibold text-white rounded-lg hover:opacity-90 disabled:opacity-60"
              >
                {buscando ? "Buscando..." : "Buscar"}
              </button>

              <button
                onClick={centrarEnZona}
                disabled={!proyecto.zona}
                title={!proyecto.zona ? "Primero delimita una zona" : "Centrar el mapa en la zona delimitada"}
                className={`whitespace-nowrap border px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  proyecto.zona
                    ? "border-[#1C5DAC] text-[#1C5DAC] hover:bg-[#1C5DAC]/10"
                    : "cursor-not-allowed border-[#4B5563]/50 text-[#4B5563]/50"
                }`}
              >
                📍 Centrar en zona
              </button>
            </div>

            {errorBusqueda && <p className="mb-3 text-sm text-red-400">{errorBusqueda}</p>}

            {delimitando && (
              <div className="mb-3 flex items-center gap-2 border border-[#1C5DAC] bg-[#1C5DAC]/10 px-4 py-2 text-sm font-medium text-[#1C5DAC]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#1C5DAC]" />
                {delimitando === "area" && "Modo delimitación de zona activo"}
                {delimitando === "calle" && "Modo trazado de calle activo: Termina el trazado con Enter o con doble click"}
                {delimitando === "mark" && "Modo zona sensible activo: haz clic en el mapa para colocarla"}
              </div>
            )}

            {editandoZona && (
              <div className="mb-3 flex items-center gap-2 border border-yellow-500 bg-yellow-500/70 px-4 py-2 text-sm font-medium text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-yellow-400" />
                Editando zona: arrastra los vértices y luego "Guardar zona"
              </div>
            )}

            {trazoPendiente && (
              <div className="mb-3 flex items-center gap-2 border border-[#1C5DAC] bg-[#1C5DAC]/10 px-4 py-2 text-sm font-medium text-[#1C5DAC]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#1C5DAC]" />
                Trazo listo — guarda los datos de la calle o cancélalo desde el panel lateral
              </div>
            )}

            <section className="labacam-map-canvas relative h-[78vh] min-h-[600px] overflow-hidden border border-dash-border">
              <div ref={mapRef} className="h-full w-full" />
            </section>

            {errorCalles && <p className="mt-4 text-sm text-red-400">{errorCalles}</p>}
            {cargandoCalles && (
              <p className="mt-4 text-sm text-[#4B5563]">Cargando calles guardadas...</p>
            )}
          </div>

          <div className="labacam-tools-sidebar flex w-64 flex-col gap-y-4">
            <div className="border border-slate-300 bg-white/70 rounded-lg p-3">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#243B53]">
                Zona de trabajo
              </h2>

              {!proyecto.zona && (
                <button
                  onClick={() => setDelimitando((actual) => (actual === "area" ? null : "area"))}
                  disabled={modoOcupado && delimitando !== "area"}
                  className={`w-full px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors ${
                    delimitando === "area"
                      ? "bg-[#154682] text-[#70adf7] ring-2 ring-[#70adf7] rounded-lg"
                      : "bg-[#1C5DAC] text-white hover:opacity-90"
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  {delimitando === "area" ? "Cancelar delimitación" : "Delimitar zona"}
                </button>
              )}

              {proyecto.zona && !editandoZona && (
                <div className="flex gap-2">
                  <button
                    onClick={editarZona}
                    disabled={modoOcupado}
                    className="flex-1 bg-[#1C5DAC] px-2 py-2 text-sm font-semibold rounded-lg text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Editar
                  </button>
                  <button
                    onClick={pedirBorrarZona}
                    disabled={modoOcupado}
                    className="flex-1 border border-red-500 px-2 py-2 text-sm font-semibold rounded-lg text-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Borrar
                  </button>
                </div>
              )}

              {proyecto.zona && editandoZona && (
                <div className="flex gap-2">
                  <button
                    onClick={guardarEdicionZona}
                    className="flex-1 bg-[#1C5DAC] px-2 py-2 text-sm font-semibold rounded-lg text-white hover:opacity-90"
                  >
                    Guardar zona
                  </button>
                  <button
                    onClick={cancelarEdicionZona}
                    className="flex-1 border border-[#1C5DAC] rounded-lg px-2 py-2 text-sm font-semibold text-[#4B5563] hover:bg-[#1C5DAC]/20"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>

            <div className="h-px w-full bg-[#1C5DAC]" />

            <div className="border border-slate-300 bg-white/70 p-3 rounded-lg">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#052B59]">
                Calles
              </h2>

              {!trazoPendiente && delimitando !== "calle" && (
                <button
                  onClick={() => setDelimitando("calle")}
                  disabled={!proyecto.zona || modoOcupado}
                  title={!proyecto.zona ? "Primero delimita una zona" : undefined}
                  className="w-full bg-[#1C5DAC] px-2 py-2 text-sm font-semibold rounded-lg text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Crear calle
                </button>
              )}

              {!trazoPendiente && delimitando === "calle" && (
                <button
                  onClick={() => setDelimitando(null)}
                  className="w-full bg-[#1C5DAC] px-2 py-2 text-sm font-semibold rounded-lg text-white ring-2 ring-[#1C5DAC]"
                >
                  Cancelar trazado
                </button>
              )}

              {trazoPendiente && (
                <div className="flex gap-2">
                  <button
                    onClick={abrirModalParaGuardarTrazo}
                    className="flex-1 bg-[#1C5DAC] px-2 py-2 text-sm font-semibold rounded-lg text-white hover:opacity-90"
                  >
                    Guardar calle
                  </button>
                  <button
                    onClick={cancelarTrazoPendiente}
                    className="flex-1 border border-red-500 px-2 py-2 text-sm font-semibold rounded-lg text-red-400 hover:bg-red-500/10"
                  >
                    Cancelar trazado
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => setDelimitando((actual) => (actual === "mark" ? null : "mark"))}
              disabled={
                !proyecto.zona ||
                guardandoZonasSensibles ||
                (modoOcupado && delimitando !== "mark")
              }
              title={!proyecto.zona ? "Primero delimita una zona" : undefined}
              className={`w-full px-2 py-2 text-sm font-semibold rounded-lg transition-colors ${
                delimitando === "mark"
                  ? "bg-[#154682] text-[#70adf7] ring-2 ring-[#1C5DAC]"
                  : "bg-[#154682] text-white hover:opacity-90"
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {delimitando === "mark" ? "Dejar de añadir zona sensible" : "Añadir zona sensible"}
            </button>

            {delimitando === "mark" && (
              <div className="border border-slate-300 bg-white/70 rounded-lg p-4">
                <h2 className="mb-3 text-sm font-semibold">Parámetros de la zona sensible</h2>
                <label className="mb-3 flex flex-col gap-1 text-sm">
                  <span>Tipo de zona sensible</span>
                  <select
                    value={tipoMarcador}
                    onChange={(e) => setTipoMarcador(e.target.value)}
                    className="w-full border border-[#154682] rounded-lg bg-white px-2 py-1.5 text-sm text-[#154682] outline-none"
                  >
                    {Object.entries(TIPOS_ZONA_SENSIBLE).map(([clave, { etiqueta }]) => (
                      <option key={clave} value={clave}>
                        {etiqueta}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="mb-3 text-xs text-[#4B5563]">
                  Nivel de referencia: {TIPOS_ZONA_SENSIBLE[tipoMarcador].nivelReferenciaDb} dB(A).
                  El informe compara el ruido recibido en el punto con este valor.
                </p>
                <label className="flex flex-col gap-1 text-sm">
                  <span>Nombre (opcional)</span>
                  <input
                    type="text"
                    value={nombreMarcador}
                    onChange={(e) => setNombreMarcador(e.target.value)}
                    maxLength={60}
                    placeholder="Ej: Escuela Arauco"
                    className="w-full border border-[#154682] rounded-lg bg-white px-2 py-1.5 text-sm text-[#154682] outline-none placeholder:text-[#4B5563]/60"
                  />
                </label>
              </div>
            )}

            <div className="border border-slate-300 bg-white/70 p-3 rounded-lg">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#052B59]">
                Zonas sensibles ({marcadores.length})
              </h2>
              {guardandoZonasSensibles && (
                <p className="mb-2 text-xs text-[#4B5563]">Guardando cambios...</p>
              )}
              {marcadores.length === 0 ? (
                <p className="text-xs text-[#4B5563]">Aún no hay zonas sensibles.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {marcadores.map((marcador) => {
                    const posicion = marcador.layer.getLatLng();
                    return (
                      <li
                        key={marcador.id}
                        className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-xs text-[#243B53]">
                            {marcador.nombre}
                            <br />
                            {posicion.lat.toFixed(4)}, {posicion.lng.toFixed(4)}
                          </span>
                          <button
                            type="button"
                            onClick={() => pedirBorrarMarcador(marcador)}
                            disabled={guardandoZonasSensibles}
                            className="shrink-0 rounded px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                            aria-label={`Eliminar ${marcador.nombre}`}
                          >
                            Borrar
                          </button>
                        </div>
                        <select
                          value={marcador.tipo}
                          onChange={(e) => cambiarTipoMarcador(marcador, e.target.value)}
                          disabled={guardandoZonasSensibles}
                          aria-label={`Tipo de ${marcador.nombre}`}
                          className="w-full rounded-lg border border-[#154682] bg-white px-2 py-1 text-xs text-[#154682] outline-none disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {Object.entries(TIPOS_ZONA_SENSIBLE).map(([clave, { etiqueta }]) => (
                            <option key={clave} value={clave}>
                              {etiqueta}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[#4B5563]">
                          Nivel de referencia:{" "}
                          {TIPOS_ZONA_SENSIBLE[marcador.tipo]?.nivelReferenciaDb ?? "-"} dB(A)
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="border border-slate-300 bg-white/70 p-3 rounded-lg">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#154682]">
                Rango de tiempo
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span>Hora de inicio</span>
                  <input
                    type="time"
                    value={horaInicio}
                    onChange={(e) => {
                      setHoraInicio(e.target.value);
                      setErrorRangoTiempo("");
                      setMensajeRangoTiempo("");
                    }}
                    className="w-full rounded-lg border border-[#154682] bg-white px-2 py-1.5 text-sm text-[#154682] outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span>Hora de término</span>
                  <input
                    type="time"
                    value={horaFin}
                    onChange={(e) => {
                      setHoraFin(e.target.value);
                      setErrorRangoTiempo("");
                      setMensajeRangoTiempo("");
                    }}
                    className="w-full rounded-lg border border-[#154682] bg-white px-2 py-1.5 text-sm text-[#154682] outline-none"
                  />
                </label>
              </div>
              <p className="mt-2 text-xs text-[#4B5563]">
                {proyecto.horaInicio && proyecto.horaFin
                  ? `Rango aplicado: ${proyecto.horaInicio} a ${proyecto.horaFin}`
                  : "Sin rango de tiempo aplicado."}
              </p>
              {errorRangoTiempo && (
                <p className="mt-2 text-xs text-red-600" role="alert">
                  {errorRangoTiempo}
                </p>
              )}
              {mensajeRangoTiempo && (
                <p className="mt-2 text-xs text-emerald-700" role="status">
                  {mensajeRangoTiempo}
                </p>
              )}
              <button
                type="button"
                onClick={aplicarRangoTiempo}
                disabled={guardandoRangoTiempo}
                className="mt-3 w-full rounded-lg bg-[#154682] px-2 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {guardandoRangoTiempo ? "Aplicando…" : "Aplicar rango"}
              </button>
            </div>

            <div className="border border-slate-300 bg-white/70 p-3 rounded-lg">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#154682]">
                Niveles de ruido dB(A)
              </h2>
              <div className="flex flex-col gap-1.5">
                {NIVELES_RUIDO.map(({ color, rango }) => (
                  <div key={color} className="flex items-center gap-2 text-sm">
                    <span
                      className="h-3 w-6 border border-[#154682]/40"
                      style={{ backgroundColor: color }}
                    />
                    <span>{rango} dB(A)</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-[#154682]">
                Superficie continua RLS-90 / DIN 18005-2 desde 45 dB(A), con suma energética entre calles; no considera edificios ni terreno.
              </p>
              <button
                type="button"
                onClick={() => setMostrarSuperficieRuido((visible) => !visible)}
                disabled={!proyecto.zona || !hayTraficoRegistrado}
                className="mt-3 w-full border border-[#154682] px-2 py-2 text-sm font-semibold rounded-lg text-[#154682] hover:bg-[#154682]/40 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {mostrarSuperficieRuido ? "Ocultar superficie" : "Mostrar superficie"}
              </button>
              <button
                type="button"
                onClick={exportarMapa}
                disabled={!proyecto.zona || !hayTraficoRegistrado || exportando}
                className="mt-2 w-full bg-[#154682] px-2 py-2 text-sm font-semibold text-white rounded-lg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {exportando ? "Generando vista previa…" : "Exportar mapa"}
              </button>
              {errorExportar && <p className="mt-2 text-xs text-red-400">{errorExportar}</p>}
            </div>

            <button
              type="button"
              onClick={() => setInstruccionesAbiertas(true)}
              className="w-full border border-[#154682] px-2 py-2 text-sm font-semibold rounded-lg text-[#154682] hover:bg-[#154682]/40"
            >
              Cómo usar el mapa
            </button>
          </div>
        </div>
      </div>

      <CalleModal
        abierto={modalCalleAbierto}
        datosIniciales={modalDatosIniciales}
        modeloCalculo={proyecto.modeloCalculo || MODELO_RLS90}
        error={errorGuardarCalle}
        onGuardar={guardarCalleDesdeModal}
        onEliminar={eliminarCalleDesdeModal}
        onCancelar={cancelarModalCalle}
      />

      <ExportarMapaModal
        vista={vistaPrevia}
        descargando={descargando}
        error={errorDescarga}
        onDescargar={() => descargarVistaPrevia("png")}
        onDescargarPdf={() => descargarVistaPrevia("pdf")}
        onCerrar={cerrarVistaPrevia}
      />

      <InstruccionesMapaModal
        abierto={instruccionesAbiertas}
        modeloCalculo={proyecto.modeloCalculo}
        onCerrar={() => setInstruccionesAbiertas(false)}
      />

      <ColaboradoresModal
        abierto={modalColaboradoresAbierto}
        onCerrar={() => setModalColaboradoresAbierto(false)}
        proyectoId={proyectoId}
        esPropietario={esPropietario}
      />

      <PanelActividad
        abierto={panelActividadAbierto}
        onCerrar={() => setPanelActividadAbierto(false)}
        usuariosConectados={usuariosConectados}
        actividades={actividades}
      />

      <MensajeModal
        abierto={mensajeModal !== null}
        titulo={mensajeModal?.titulo}
        mensaje={mensajeModal?.mensaje}
        textoConfirmar={mensajeModal?.textoConfirmar}
        onConfirmar={mensajeModal?.onConfirmar}
        onCerrar={() => setMensajeModal(null)}
      />
    </main>
  );
};

export default MapaProyecto;
