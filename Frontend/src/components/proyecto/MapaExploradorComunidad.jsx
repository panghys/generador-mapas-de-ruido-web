/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";

import { centroGeograficoZona } from "./centroGeograficoZona";
import "./MapaExploradorComunidad.css";

const PROYECTOS_VACIOS = [];

function crearIconoPunto() {
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
    html: `
      <div class="grid h-[34px] w-[34px] place-items-center rounded-full bg-white shadow-lg ring-[3px] ring-brand/80 transition hover:scale-110 motion-reduce:transition-none">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 10v4M7 6v12M11 3v18M15 7v10M19 10v4" stroke="#2a86b4" stroke-width="2" stroke-linecap="round" />
        </svg>
      </div>
    `,
  });
}

function crearIconoCluster(cluster) {
  const cantidad = cluster.getChildCount();
  const tamano = cantidad < 3 ? 46 : cantidad < 5 ? 54 : 62;
  const gradiente =
    cantidad < 5
      ? "from-sky-400 to-brand"
      : "from-brand to-navy";

  return L.divIcon({
    className: "",
    iconSize: [tamano, tamano],
    iconAnchor: [tamano / 2, tamano / 2],
    html: `
      <div class="grid place-items-center rounded-full bg-brand/20 p-1.5 transition hover:scale-110 motion-reduce:transition-none" style="width:${tamano}px;height:${tamano}px">
        <div class="grid h-full w-full place-items-center rounded-full bg-gradient-to-br ${gradiente} text-[15px] font-bold text-white shadow-lg ring-2 ring-white">
          ${cantidad}
        </div>
      </div>
    `,
  });
}

function crearPopupSeguro(proyecto, alAbrir) {
  const contenedor = document.createElement("div");
  contenedor.className = "w-[224px] overflow-hidden rounded-2xl bg-white shadow-xl";

  const franja = document.createElement("div");
  franja.className = "h-14 bg-gradient-to-r from-emerald-400 via-yellow-300 to-red-500";
  franja.setAttribute("aria-hidden", "true");

  const cuerpo = document.createElement("div");
  cuerpo.className = "p-3.5";

  const eyebrow = document.createElement("p");
  eyebrow.className = "text-[10px] font-bold uppercase tracking-[.14em] text-brand";
  eyebrow.textContent = "Estudio acústico";

  const nombre = document.createElement("h3");
  nombre.className = "mt-0.5 break-words text-[15px] font-semibold text-navy";
  nombre.textContent = proyecto.nombre || "Mapa acústico sin nombre";

  const cantidad = Number(proyecto.cantidad_valoraciones || 0);
  const promedio = Number(proyecto.valoracion_promedio || 0);
  const textoValoracion = cantidad > 0
    ? `★ ${Number.isFinite(promedio) ? promedio.toFixed(1) : "0.0"} · ${cantidad} ${cantidad === 1 ? "valoración" : "valoraciones"}`
    : "Sin valoraciones";
  const lugar = [proyecto.comuna, proyecto.region].filter(Boolean).join(", ");

  const detalle = document.createElement("p");
  detalle.className = "mt-0.5 break-words text-xs text-mute";
  detalle.textContent = `${lugar || "Ubicación no especificada"} · ${textoValoracion}`;

  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "mt-3 w-full rounded-xl bg-navy py-2 text-xs font-semibold text-white transition hover:bg-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 motion-reduce:transition-none";
  boton.textContent = "Abrir mapa";
  boton.setAttribute("aria-label", `Abrir mapa ${proyecto.nombre || "acústico"}`);
  boton.addEventListener("click", (evento) => {
    evento.stopPropagation();
    alAbrir(proyecto.id);
  });

  cuerpo.append(eyebrow, nombre, detalle, boton);
  contenedor.append(franja, cuerpo);
  return contenedor;
}

function CabeceraExplorador() {
  return (
    <header className="px-5 pb-4 pt-6 text-center">
      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-brand">
        Explorador geográfico
      </p>
      <h2 className="mt-1.5 text-lg font-bold text-navy">
        Mapa de proyectos
      </h2>
      <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-mute">
        Descubre dónde se han creado mapas de ruido. Acerca una burbuja para ver cada proyecto en su ubicación exacta.
      </p>
    </header>
  );
}

export default function MapaExploradorComunidad({
  proyectos = PROYECTOS_VACIOS,
  loading = false,
  error = "",
}) {
  const navigate = useNavigate();
  const contenedorRef = useRef(null);
  const mapaRef = useRef(null);
  const clustersRef = useRef(null);
  const proyectosVisiblesRef = useRef([]);
  const actualizarVistaRef = useRef(() => {});
  const [mapaListo, setMapaListo] = useState(false);
  const [cantidadEnVista, setCantidadEnVista] = useState(0);
  const [regionActiva, setRegionActiva] = useState("chile");
  const listaProyectos = Array.isArray(proyectos) ? proyectos : PROYECTOS_VACIOS;

  const proyectosConCentro = useMemo(() => {
    return listaProyectos
      .filter(
        (proyecto) =>
          (proyecto?.es_publico === true || proyecto?.es_publico === 1 || proyecto?.es_publico === "1") &&
          String(proyecto?.estado || "").toLowerCase() === "listo"
      )
      .map((proyecto) => ({
        proyecto,
        centro: centroGeograficoZona(proyecto.zona),
      }))
      .filter(({ centro }) =>
        centro &&
        Number.isFinite(centro.lat) &&
        Number.isFinite(centro.lng) &&
        centro.lat >= -90 &&
        centro.lat <= 90 &&
        centro.lng >= -180 &&
        centro.lng <= 180
      );
  }, [listaProyectos]);

  proyectosVisiblesRef.current = proyectosConCentro;

  // La instancia de Leaflet se crea una sola vez por montaje.
  useEffect(() => {
    if (loading) return undefined;

    const elemento = contenedorRef.current;
    if (!elemento) return undefined;

    const mapa = L.map(elemento, {
      zoomControl: false,
      minZoom: 2,
      worldCopyJump: true,
      preferCanvas: true,
    }).setView([-37, -72], 5);

    const reducirMovimiento =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      crossOrigin: true,
      minZoom: 2,
    }).addTo(mapa);

    L.control.attribution({ position: "bottomleft", prefix: false }).addTo(mapa);

    const grupo = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 60,
      spiderfyOnMaxZoom: true,
      zoomToBoundsOnClick: true,
      animate: !reducirMovimiento,
      iconCreateFunction: crearIconoCluster,
    });

    grupo.addTo(mapa);

    const actualizarVista = () => {
      const limites = mapa.getBounds();
      const cantidad = proyectosVisiblesRef.current.filter(({ centro }) =>
        limites.contains([centro.lat, centro.lng])
      ).length;

      setCantidadEnVista(cantidad);
      setRegionActiva(mapa.getZoom() < 4 ? "mundo" : "chile");
    };

    actualizarVistaRef.current = actualizarVista;
    mapa.on("moveend zoomend", actualizarVista);

    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => mapa.invalidateSize({ pan: false }))
      : null;
    observer?.observe(elemento);

    mapaRef.current = mapa;
    clustersRef.current = grupo;
    setMapaListo(true);
    actualizarVista();

    return () => {
      observer?.disconnect();
      mapa.off("moveend zoomend", actualizarVista);
      grupo.clearLayers();
      mapa.remove();
      mapaRef.current = null;
      clustersRef.current = null;
      actualizarVistaRef.current = () => {};
      setMapaListo(false);
    };
  }, [loading]);

  // Cambia los marcadores sin recrear el mapa ni el grupo de clusters.
  useEffect(() => {
    const grupo = clustersRef.current;
    if (!mapaListo || !grupo) return;

    grupo.clearLayers();

    const iconoPunto = crearIconoPunto();
    const marcadores = proyectosConCentro.map(({ proyecto, centro }) => {
      const marcador = L.marker([centro.lat, centro.lng], {
        icon: iconoPunto,
        title: proyecto.nombre || `Proyecto ${proyecto.id}`,
        alt: proyecto.nombre || `Proyecto ${proyecto.id}`,
        keyboard: true,
      });

      marcador.bindPopup(
        crearPopupSeguro(proyecto, (id) => navigate(`/comunidad/${id}`)),
        {
          minWidth: 224,
          maxWidth: 224,
          closeButton: false,
          autoPan: true,
          className: "mapa-explorador-popup",
        }
      );

      return marcador;
    });

    grupo.addLayers(marcadores);
    actualizarVistaRef.current();
  }, [proyectosConCentro, mapaListo, navigate]);

  const irAChile = () => mapaRef.current?.flyTo([-37, -72], 5);
  const irAMundo = () => mapaRef.current?.flyTo([15, -30], 2);
  const acercar = () => mapaRef.current?.zoomIn();
  const alejar = () => mapaRef.current?.zoomOut();

  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_10px_40px_-12px_rgba(26,90,140,.2)]">
      <CabeceraExplorador />

      <div className="relative border-t border-line">
        {loading ? (
          <div
            className="relative z-0 h-[460px] animate-pulse bg-[#cde7f5] sm:h-[540px] motion-reduce:animate-none"
            role="status"
            aria-label="Cargando mapa explorador"
          >
            <div className="absolute inset-x-8 top-16 h-24 rounded-3xl bg-white/35" />
            <div className="absolute bottom-20 left-1/4 h-28 w-28 rounded-full bg-white/40" />
            <div className="absolute bottom-24 right-1/4 h-16 w-16 rounded-full bg-white/40" />
          </div>
        ) : (
          <div
            ref={contenedorRef}
            className="mapa-explorador-leaflet relative z-0 h-[460px] bg-[#cde7f5] sm:h-[540px]"
            role="application"
            aria-label="Mapa interactivo de proyectos acústicos públicos"
          />
        )}

        {!loading && (
          <>
            <div className="absolute left-3 top-3 z-10 flex gap-1 rounded-full bg-white/90 p-1 shadow-md ring-1 ring-line backdrop-blur">
              <button
                type="button"
                onClick={irAChile}
                aria-label="Ver proyectos en Chile"
                aria-pressed={regionActiva === "chile"}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand motion-reduce:transition-none ${regionActiva === "chile" ? "bg-brand text-white" : "text-navy hover:bg-sky-50"}`}
              >
                Chile
              </button>
              <button
                type="button"
                onClick={irAMundo}
                aria-label="Ver proyectos en el mundo"
                aria-pressed={regionActiva === "mundo"}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand motion-reduce:transition-none ${regionActiva === "mundo" ? "bg-brand text-white" : "text-navy hover:bg-sky-50"}`}
              >
                Mundo
              </button>
            </div>

            <div
              className="absolute right-3 top-3 z-10 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-navy shadow-md ring-1 ring-line backdrop-blur"
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="text-brand">{cantidadEnVista}</span>{" "}
              {cantidadEnVista === 1 ? "proyecto en vista" : "proyectos en vista"}
            </div>

            <div className="absolute bottom-6 right-3 z-10 flex flex-col overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-line">
              <button
                type="button"
                onClick={acercar}
                aria-label="Acercar"
                className="h-9 w-9 text-lg font-semibold text-navy transition hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand motion-reduce:transition-none"
              >
                +
              </button>
              <div className="h-px bg-line" />
              <button
                type="button"
                onClick={alejar}
                aria-label="Alejar"
                className="h-9 w-9 text-lg font-semibold text-navy transition hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand motion-reduce:transition-none"
              >
                −
              </button>
            </div>
          </>
        )}

        {!loading && proyectosConCentro.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center bg-[#cde7f5]/45 px-8 text-center">
            <div className="rounded-2xl bg-white/95 px-5 py-4 shadow-md ring-1 ring-line">
              <p className="text-sm font-semibold text-navy">
                {error
                  ? "No se pudo cargar el mapa explorador"
                  : listaProyectos.some((proyecto) =>
                      (proyecto?.es_publico === true || proyecto?.es_publico === 1 || proyecto?.es_publico === "1") &&
                      String(proyecto?.estado || "").toLowerCase() === "listo"
                    )
                    ? "Los mapas públicos aún no tienen una ubicación utilizable"
                    : "Aún no hay mapas públicos para mostrar"}
              </p>
              {error && (
                <p className="mt-1 text-xs text-mute">Intenta recargar la comunidad.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="border-t border-line bg-slate-50/70 px-5 py-3 text-center">
        <p className="text-xs font-semibold text-navy">
          Arrastra para explorar · Haz clic en una burbuja para acercar · Haz clic en un punto para abrir
        </p>
        <p className="mt-0.5 text-[10px] text-mute">
          Los marcadores muestran proyectos públicos listos con una ubicación válida.
        </p>
      </footer>
    </section>
  );
}
