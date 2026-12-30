import { jsPDF } from "jspdf";
import { obtenerColorRuido } from "./nivelesRuido.js";
import { NOMBRE_MODELO } from "./modeloRuido.js";
import { INTER_EXTRABOLD, INTER_REGULAR, INTER_SEMIBOLD } from "./fuentesInforme.js";
import {
  CANTIDAD_CALLES_RANKING,
  UMBRALES_REFERENCIA_DB,
  etiquetaPeriodo,
} from "./estadisticasRuido.js";

const ANCHO_PAGINA = 210;
const ALTO_PAGINA = 297;
const MARGEN = 14;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;
const ALTO_CABECERA = 20;
const ALTO_PIE = 14;
const PADDING_TARJETA = 6;
const ANCHO_INTERIOR = ANCHO_UTIL - PADDING_TARJETA * 2;
const SEPARACION_TARJETAS = 5;
const NIVEL_BASE_RANKING_DB = 40;

const AZUL = [21, 91, 145];
const AZUL_OSCURO = [21, 60, 91];
const AZUL_LOGO = [17, 75, 122];
const TEXTO = [36, 52, 71];
const SUAVE = [97, 116, 135];
const TENUE = [129, 147, 163];
const BORDE = [220, 229, 236];
const FONDO = [244, 247, 250];
const BLANCO = [255, 255, 255];
const CLARO = [234, 244, 250];
const BORDE_CLARO = [207, 226, 238];
const ZEBRA = [248, 251, 253];
const PISTA_BARRA = [236, 242, 247];
const GRIS_BARRA = [203, 213, 225];
const VERDE = [40, 118, 83];
const ROJO = [185, 28, 28];

const hexARgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

const numero = (valor, decimales = 1) =>
  Number(valor).toLocaleString("es-CL", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

const formatearArea = (m2) => `${numero(m2 / 10000, 2)} ha`;
const formatearLargo = (m) => (m >= 1000 ? `${numero(m / 1000, 2)} km` : `${numero(m, 0)} m`);

const registrarFuentes = (pdf) => {
  pdf.addFileToVFS("Inter-Regular.ttf", INTER_REGULAR);
  pdf.addFont("Inter-Regular.ttf", "Inter", "normal");
  pdf.addFileToVFS("Inter-SemiBold.ttf", INTER_SEMIBOLD);
  pdf.addFont("Inter-SemiBold.ttf", "Inter", "bold");
  pdf.addFileToVFS("Inter-ExtraBold.ttf", INTER_EXTRABOLD);
  pdf.addFont("Inter-ExtraBold.ttf", "InterXB", "normal");
};

const PESOS = {
  normal: ["Inter", "normal"],
  semi: ["Inter", "bold"],
  extra: ["InterXB", "normal"],
};

const fijarTexto = (pdf, { peso = "normal", tamano = 9, color = TEXTO } = {}) => {
  const [familia, estilo] = PESOS[peso];
  pdf.setFont(familia, estilo);
  pdf.setFontSize(tamano);
  pdf.setTextColor(...color);
};

const escribir = (pdf, texto, x, y, estilo, alinear = "left") => {
  fijarTexto(pdf, estilo);
  pdf.text(texto, x, y, { align: alinear });
};

const recortar = (pdf, texto, ancho) => {
  if (pdf.getTextWidth(texto) <= ancho) return texto;
  let corto = texto;
  while (corto.length > 1 && pdf.getTextWidth(`${corto}...`) > ancho) corto = corto.slice(0, -1);
  return `${corto}...`;
};

const rellenarPagina = (pdf, ancho, alto) => {
  pdf.setFillColor(...FONDO);
  pdf.rect(0, 0, ancho, alto, "F");
};

const crearContexto = (pdf, paginas) => ({ pdf, paginas, y: ALTO_CABECERA + 6 });

const nuevaPagina = (ctx) => {
  ctx.pdf.addPage("a4", "portrait");
  ctx.paginas.push({ ancho: ANCHO_PAGINA, alto: ALTO_PAGINA });
  rellenarPagina(ctx.pdf, ANCHO_PAGINA, ALTO_PAGINA);
  ctx.y = ALTO_CABECERA + 6;
};

const asegurarEspacio = (ctx, alto) => {
  if (ctx.y + alto > ALTO_PAGINA - ALTO_PIE) nuevaPagina(ctx);
};

const dibujarTarjeta = (pdf, x, y, ancho, alto) => {
  pdf.setFillColor(...BLANCO);
  pdf.setDrawColor(...BORDE);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(x, y, ancho, alto, 2.5, 2.5, "FD");
};

const altoEncabezado = (subtitulo) => (subtitulo ? 15 : 10);

const seccion = (ctx, { titulo, subtitulo, alto }, dibujarContenido) => {
  const { pdf } = ctx;
  const total = PADDING_TARJETA * 2 + altoEncabezado(subtitulo) + alto - 2;
  asegurarEspacio(ctx, total);
  dibujarTarjeta(pdf, MARGEN, ctx.y, ANCHO_UTIL, total);
  const x = MARGEN + PADDING_TARJETA;
  const yInicio = ctx.y;
  escribir(pdf, titulo, x, yInicio + PADDING_TARJETA + 4, { peso: "extra", tamano: 11, color: AZUL_OSCURO });
  if (subtitulo) {
    escribir(pdf, subtitulo, x, yInicio + PADDING_TARJETA + 9.2, { tamano: 8, color: SUAVE });
  }
  dibujarContenido(x, yInicio + PADDING_TARJETA + altoEncabezado(subtitulo));
  ctx.y = yInicio + total + SEPARACION_TARJETAS;
};

const dibujarLogo = (pdf, x, y, lado) => {
  pdf.setFillColor(...AZUL_LOGO);
  pdf.roundedRect(x, y, lado, lado, lado * 0.25, lado * 0.25, "F");
  const barras = [
    [3, 10, 14],
    [7, 7, 17],
    [11, 4, 20],
    [15, 8, 16],
    [19, 6, 18],
    [22, 10, 14],
  ];
  const margenInterno = lado * 0.04;
  const escala = (lado - margenInterno * 2) / 24;
  pdf.setDrawColor(255, 255, 255);
  pdf.setLineWidth(lado * 0.075);
  pdf.setLineCap("round");
  for (const [cx, y1, y2] of barras) {
    const px = x + margenInterno + cx * escala;
    pdf.line(px, y + margenInterno + y1 * escala, px, y + margenInterno + y2 * escala);
  }
  pdf.setLineCap("butt");
};

const dibujarCabecera = (pdf, ancho) => {
  pdf.setFillColor(...AZUL);
  pdf.rect(0, 0, ancho, 1.6, "F");
  dibujarLogo(pdf, MARGEN, 5.2, 9);
  escribir(pdf, "NoiseMap", MARGEN + 11.5, 9.6, { peso: "extra", tamano: 12.5, color: AZUL_OSCURO });
  escribir(pdf, "CARTOGRAFÍA ACÚSTICA", MARGEN + 11.5, 13.2, { peso: "semi", tamano: 5.6, color: TENUE });
  escribir(pdf, "Informe de mapa de ruido", ancho - MARGEN, 10.8, { peso: "semi", tamano: 8.5, color: SUAVE }, "right");
  pdf.setDrawColor(...BORDE);
  pdf.setLineWidth(0.3);
  pdf.line(MARGEN, 16.5, ancho - MARGEN, 16.5);
};

const dibujarPie = (pdf, { ancho, alto }, pagina, total, fecha) => {
  pdf.setDrawColor(...BORDE);
  pdf.setLineWidth(0.3);
  pdf.line(MARGEN, alto - 11, ancho - MARGEN, alto - 11);
  escribir(pdf, `NoiseMap  ·  Informe generado el ${fecha}`, MARGEN, alto - 6.5, { tamano: 7.5, color: TENUE });
  escribir(pdf, `Página ${pagina} de ${total}`, ancho - MARGEN, alto - 6.5, { tamano: 7.5, color: TENUE }, "right");
};

const dibujarPortada = (ctx, { meta }, fechaLarga) => {
  const { pdf } = ctx;
  fijarTexto(pdf, { peso: "extra", tamano: 20 });
  const lineas = pdf.splitTextToSize(meta.nombre, ANCHO_INTERIOR).slice(0, 2);
  const alto = PADDING_TARJETA * 2 + 9 + lineas.length * 8.4 + 8;
  asegurarEspacio(ctx, alto);
  dibujarTarjeta(pdf, MARGEN, ctx.y, ANCHO_UTIL, alto);
  const x = MARGEN + PADDING_TARJETA;
  let y = ctx.y + PADDING_TARJETA;

  fijarTexto(pdf, { peso: "semi", tamano: 6.5 });
  const textoChip = "Informe de análisis";
  const anchoChip = pdf.getTextWidth(textoChip) + 6;
  pdf.setFillColor(...CLARO);
  pdf.setDrawColor(...BORDE_CLARO);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(x, y, anchoChip, 5.2, 2.6, 2.6, "FD");
  escribir(pdf, textoChip, x + 3, y + 3.6, { peso: "semi", tamano: 6.5, color: AZUL });
  y += 9;

  lineas.forEach((linea, indice) => {
    escribir(pdf, linea, x, y + 6 + indice * 8.4, { peso: "extra", tamano: 20, color: AZUL_OSCURO });
  });
  y += lineas.length * 8.4 + 1;

  escribir(pdf, fechaLarga, x + ANCHO_INTERIOR, ctx.y + PADDING_TARJETA + 3.6, { tamano: 8, color: SUAVE }, "right");
  const subtitulo = [
    meta.ubicacion,
    NOMBRE_MODELO[meta.modelo] || "RLS-90",
    meta.rangoTiempo ? `Rango horario ${meta.rangoTiempo}` : "",
  ]
    .filter(Boolean)
    .join("  ·  ");
  escribir(pdf, recortar(pdf, subtitulo, ANCHO_INTERIOR), x, y + 6, { tamano: 9, color: SUAVE });
  ctx.y += alto + SEPARACION_TARJETAS;
};

const dibujarKpi = (pdf, x, y, ancho, { etiqueta, valor, unidad }) => {
  pdf.setFillColor(...CLARO);
  pdf.setDrawColor(...BORDE_CLARO);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(x, y, ancho, 19, 2, 2, "FD");
  escribir(pdf, etiqueta, x + 3.5, y + 5.6, { tamano: 7, color: SUAVE });
  fijarTexto(pdf, { peso: "extra", tamano: 15, color: AZUL });
  pdf.text(valor, x + 3.5, y + 14.2);
  if (unidad) {
    const anchoValor = pdf.getTextWidth(valor);
    escribir(pdf, unidad, x + 3.5 + anchoValor + 1.2, y + 14.2, { peso: "semi", tamano: 8, color: AZUL });
  }
};

const dibujarResumen = (ctx, { meta, estadisticas }) => {
  const periodos = estadisticas.periodos.map(etiquetaPeriodo).join(" / ") || "No indicado";
  const nivelMaximo =
    estadisticas.nivelMaximoDb === null
      ? { valor: "-", unidad: "" }
      : { valor: numero(estadisticas.nivelMaximoDb), unidad: "dB(A)" };
  const largo = formatearLargo(estadisticas.largoTotalM).split(" ");
  seccion(ctx, { titulo: "Resumen del estudio", alto: 38 }, (x, y) => {
    const { pdf } = ctx;
    const separacion = 3;
    const ancho = (ANCHO_INTERIOR - separacion * 3) / 4;
    const tarjetas = [
      { etiqueta: "Calles analizadas", valor: String(estadisticas.calles.length), unidad: "" },
      { etiqueta: "Longitud total", valor: largo[0], unidad: largo[1] },
      { etiqueta: "Área de la zona", valor: numero(estadisticas.areaZonaM2 / 10000, 2), unidad: "ha" },
      { etiqueta: "Nivel máximo", ...nivelMaximo },
    ];
    tarjetas.forEach((kpi, i) => dibujarKpi(pdf, x + i * (ancho + separacion), y, ancho, kpi));

    const columna = ANCHO_INTERIOR / 2;
    const detalles = [
      ["Modelo de cálculo", NOMBRE_MODELO[meta.modelo] || "RLS-90"],
      ["Periodo de conteo de tráfico", periodos],
    ];
    detalles.forEach(([etiqueta, valor], i) => {
      escribir(pdf, etiqueta, x + i * columna, y + 25.5, { tamano: 7, color: TENUE });
      escribir(pdf, recortar(pdf, valor, columna - 4), x + i * columna, y + 30.5, { peso: "semi", tamano: 9.5, color: TEXTO });
    });
  });
};

const ALTO_FILA_BARRA = 7;

const dibujarFilaBarra = (pdf, x, y, { etiqueta, relleno, proporcion, texto, anchoEtiqueta, anchoBarra }) => {
  escribir(pdf, recortar(pdf, etiqueta, anchoEtiqueta - 2), x, y + 4.8, { tamano: 8.5, color: TEXTO });
  const xBarra = x + anchoEtiqueta;
  const altoBarra = 3.6;
  const yBarra = y + (ALTO_FILA_BARRA - altoBarra) / 2;
  pdf.setFillColor(...PISTA_BARRA);
  pdf.roundedRect(xBarra, yBarra, anchoBarra, altoBarra, 1.8, 1.8, "F");
  const largo = Math.max(0, Math.min(1, proporcion)) * anchoBarra;
  if (largo > 0.4) {
    pdf.setFillColor(...relleno);
    const radio = Math.min(1.8, largo / 2);
    pdf.roundedRect(xBarra, yBarra, largo, altoBarra, radio, radio, "F");
  }
  escribir(pdf, texto, xBarra + anchoBarra + 4, y + 4.8, { peso: "semi", tamano: 8.5, color: TEXTO });
};

const dibujarDistribucion = (ctx, { estadisticas }) => {
  const filas = estadisticas.distribucion;
  const maximo = Math.max(...filas.map((d) => d.porcentaje), 1);
  seccion(
    ctx,
    {
      titulo: "Distribución del área por nivel de ruido",
      subtitulo: "Porcentaje de la zona de estudio que cae en cada rango de dB(A).",
      alto: filas.length * ALTO_FILA_BARRA + 2,
    },
    (x, y) => {
      filas.forEach((banda, i) => {
        dibujarFilaBarra(ctx.pdf, x, y + i * ALTO_FILA_BARRA, {
          etiqueta: `${banda.etiqueta} dB(A)`,
          relleno: banda.color ? hexARgb(banda.color) : GRIS_BARRA,
          proporcion: banda.porcentaje / maximo,
          texto: `${numero(banda.porcentaje)} %  ·  ${formatearArea(banda.areaM2)}`,
          anchoEtiqueta: 32,
          anchoBarra: 85,
        });
      });
    }
  );
};

const dibujarCumplimiento = (ctx, { estadisticas }) => {
  const { pdf } = ctx;
  fijarTexto(pdf, { tamano: 7.8 });
  const nota = pdf.splitTextToSize(
    `Los umbrales de ${UMBRALES_REFERENCIA_DB.join(" y ")} dB(A) son valores de referencia y no corresponden a un límite normativo específico. Compare los resultados con la norma que aplique a su caso.`,
    ANCHO_INTERIOR
  );
  const filas = estadisticas.umbrales;
  seccion(
    ctx,
    {
      titulo: "Área sobre umbrales de referencia",
      subtitulo: "Porción de la zona de estudio que supera cada nivel.",
      alto: filas.length * ALTO_FILA_BARRA + 4 + nota.length * 3.6,
    },
    (x, y) => {
      filas.forEach(({ umbral, porcentaje, areaM2 }, i) => {
        dibujarFilaBarra(pdf, x, y + i * ALTO_FILA_BARRA, {
          etiqueta: `Sobre ${umbral} dB(A)`,
          relleno: AZUL,
          proporcion: porcentaje / 100,
          texto: `${numero(porcentaje)} %  ·  ${formatearArea(areaM2)}`,
          anchoEtiqueta: 32,
          anchoBarra: 85,
        });
      });
      const yNota = y + filas.length * ALTO_FILA_BARRA + 3;
      fijarTexto(pdf, { tamano: 7.8, color: SUAVE });
      nota.forEach((linea, i) => pdf.text(linea, x, yNota + 2.6 + i * 3.6));
    }
  );
};

const dibujarRanking = (ctx, { estadisticas }) => {
  const principales = estadisticas.calles.slice(0, CANTIDAD_CALLES_RANKING);
  if (principales.length === 0) return;
  const maximo = Math.max(...principales.map((c) => c.nivel25));
  const rango = Math.max(maximo - NIVEL_BASE_RANKING_DB, 1);
  seccion(
    ctx,
    {
      titulo: `Calles más ruidosas (top ${principales.length})`,
      subtitulo: `Nivel de emisión a 25 m del eje de la calle. Las barras parten desde ${NIVEL_BASE_RANKING_DB} dB(A).`,
      alto: principales.length * ALTO_FILA_BARRA + 2,
    },
    (x, y) => {
      principales.forEach((calle, i) => {
        dibujarFilaBarra(ctx.pdf, x, y + i * ALTO_FILA_BARRA, {
          etiqueta: `${i + 1}. ${calle.nombre}`,
          relleno: hexARgb(obtenerColorRuido(calle.nivel25).color),
          proporcion: (calle.nivel25 - NIVEL_BASE_RANKING_DB) / rango,
          texto: `${numero(calle.nivel25)} dB(A)`,
          anchoEtiqueta: 58,
          anchoBarra: 85,
        });
      });
    }
  );
};

const COLUMNAS_CALLES = [
  { clave: "indice", titulo: "#", ancho: 9, alinear: "left" },
  { clave: "nombre", titulo: "Calle", ancho: 50, alinear: "left" },
  { clave: "largo", titulo: "Largo", ancho: 17, alinear: "right" },
  { clave: "velocidad", titulo: "Vel.", ancho: 12, alinear: "right" },
  { clave: "livianos", titulo: "Livianos", ancho: 16, alinear: "right" },
  { clave: "medianos", titulo: "Medianos", ancho: 17, alinear: "right" },
  { clave: "pesados", titulo: "Pesados", ancho: 15, alinear: "right" },
  { clave: "motos", titulo: "Motos", ancho: 13, alinear: "right" },
  { clave: "flujoHora", titulo: "Veh/h", ancho: 14, alinear: "right" },
  { clave: "nivel", titulo: "L 25 m", ancho: 19, alinear: "right" },
];

const COLUMNAS_ZONAS = [
  { clave: "indice", titulo: "#", ancho: 9, alinear: "left" },
  { clave: "nombre", titulo: "Zona", ancho: 30, alinear: "left" },
  { clave: "tipo", titulo: "Tipo", ancho: 19, alinear: "left" },
  { clave: "calle", titulo: "Calle más cercana", ancho: 36, alinear: "left" },
  { clave: "distancia", titulo: "Dist.", ancho: 14, alinear: "right" },
  { clave: "recibido", titulo: "Recibido", ancho: 19, alinear: "right" },
  { clave: "referencia", titulo: "Referencia", ancho: 20, alinear: "right" },
  { clave: "estado", titulo: "Estado", ancho: 35, alinear: "left" },
];

const ALTO_FILA_TABLA = 6.6;

const dibujarCabeceraTabla = (ctx, columnas) => {
  const { pdf } = ctx;
  pdf.setFillColor(...AZUL_OSCURO);
  pdf.roundedRect(MARGEN, ctx.y, ANCHO_UTIL, ALTO_FILA_TABLA + 1, 1.5, 1.5, "F");
  let x = MARGEN;
  for (const col of columnas) {
    const xTexto = col.alinear === "right" ? x + col.ancho - 2 : x + 2.5;
    escribir(pdf, col.titulo, xTexto, ctx.y + 5, { peso: "semi", tamano: 7.5, color: BLANCO }, col.alinear);
    x += col.ancho;
  }
  ctx.y += ALTO_FILA_TABLA + 1;
};

const dibujarTabla = (ctx, { titulo, subtitulo, columnas, filas, celdasDeFila, nota }) => {
  const { pdf } = ctx;
  asegurarEspacio(ctx, 28 + Math.min(filas.length, 8) * ALTO_FILA_TABLA);
  escribir(pdf, titulo, MARGEN, ctx.y + 5, { peso: "extra", tamano: 11, color: AZUL_OSCURO });
  escribir(pdf, subtitulo, MARGEN, ctx.y + 10.2, { tamano: 8, color: SUAVE });
  ctx.y += 14;
  dibujarCabeceraTabla(ctx, columnas);

  filas.forEach((fila, indice) => {
    if (ctx.y + ALTO_FILA_TABLA > ALTO_PAGINA - ALTO_PIE) {
      nuevaPagina(ctx);
      dibujarCabeceraTabla(ctx, columnas);
    }
    pdf.setFillColor(...(indice % 2 === 0 ? BLANCO : ZEBRA));
    pdf.rect(MARGEN, ctx.y, ANCHO_UTIL, ALTO_FILA_TABLA, "F");
    pdf.setDrawColor(...BORDE);
    pdf.setLineWidth(0.2);
    pdf.line(MARGEN, ctx.y + ALTO_FILA_TABLA, MARGEN + ANCHO_UTIL, ctx.y + ALTO_FILA_TABLA);

    const celdas = celdasDeFila(fila, indice);
    let x = MARGEN;
    for (const col of columnas) {
      const celda = typeof celdas[col.clave] === "object" ? celdas[col.clave] : { texto: celdas[col.clave] };
      const desplazamientoPunto = celda.punto && col.alinear === "left" ? 3.5 : 0;
      const xTexto = col.alinear === "right" ? x + col.ancho - 2 : x + 2.5 + desplazamientoPunto;
      fijarTexto(pdf, { tamano: 8 });
      const texto = recortar(pdf, celda.texto, col.ancho - 4 - desplazamientoPunto);
      escribir(
        pdf,
        texto,
        xTexto,
        ctx.y + 4.5,
        { peso: celda.peso || "normal", tamano: 8, color: celda.color || TEXTO },
        col.alinear
      );
      if (celda.punto) {
        pdf.setFillColor(...celda.punto);
        const xPunto = col.alinear === "left" ? x + 3.5 : xTexto - pdf.getTextWidth(texto) - 2.2;
        pdf.circle(xPunto, ctx.y + 3.4, 1, "F");
      }
      x += col.ancho;
    }
    ctx.y += ALTO_FILA_TABLA;
  });

  ctx.y += 3;
  fijarTexto(pdf, { tamano: 7.5, color: SUAVE });
  const lineas = pdf.splitTextToSize(nota, ANCHO_UTIL);
  asegurarEspacio(ctx, lineas.length * 3.5 + 4);
  fijarTexto(pdf, { tamano: 7.5, color: SUAVE });
  lineas.forEach((linea, i) => pdf.text(linea, MARGEN, ctx.y + 2.5 + i * 3.5));
  ctx.y += lineas.length * 3.5 + SEPARACION_TARJETAS + 2;
};

const dibujarTablaCalles = (ctx, { estadisticas }) => {
  if (estadisticas.calles.length === 0) return;
  dibujarTabla(ctx, {
    titulo: "Detalle de calles",
    subtitulo: "Ordenadas de mayor a menor nivel de emisión. Largo en metros, velocidad en km/h y L 25 m en dB(A).",
    columnas: COLUMNAS_CALLES,
    filas: estadisticas.calles,
    celdasDeFila: (calle, indice) => ({
      indice: String(indice + 1),
      nombre: calle.nombre,
      largo: numero(calle.largoM, 0),
      velocidad: calle.velocidad === null ? "-" : String(calle.velocidad),
      livianos: numero(calle.livianos, 0),
      medianos: numero(calle.medianos, 0),
      pesados: numero(calle.pesados, 0),
      motos: numero(calle.motos, 0),
      flujoHora: numero(calle.flujoHora, 0),
      nivel: {
        texto: numero(calle.nivel25),
        peso: "semi",
        punto: hexARgb(obtenerColorRuido(calle.nivel25).color),
      },
    }),
    nota: "Livianos, medianos, pesados y motos corresponden al conteo registrado en el periodo de cada calle. Veh/h es el total normalizado a una hora.",
  });
};

const celdaEstadoZona = (zona) => {
  if (zona.estado === "excede") {
    return { texto: `Excede +${numero(zona.diferencia)} dB`, peso: "semi", color: ROJO, punto: ROJO };
  }
  if (zona.estado === "cumple") {
    const texto =
      zona.diferencia === null
        ? "Cumple (< 45 dB(A))"
        : `Cumple ${numero(zona.diferencia)} dB`;
    return { texto, peso: "semi", color: VERDE, punto: VERDE };
  }
  if (zona.estado === "sinDatos") return { texto: "Sin datos", color: SUAVE };
  return { texto: "Sin referencia", color: SUAVE };
};

const dibujarZonasSensibles = (ctx, { estadisticas }) => {
  const zonas = estadisticas.zonasSensibles || [];
  if (zonas.length === 0) {
    const { pdf } = ctx;
    fijarTexto(pdf, { tamano: 8.5 });
    const lineas = pdf.splitTextToSize(
      "Este proyecto no tiene zonas sensibles registradas. Cuando se agreguen zonas sensibles de colegio, hospital o sala cuna en el mapa, se compara aquí el ruido que reciben con el nivel de referencia de cada tipo.",
      ANCHO_INTERIOR
    );
    seccion(ctx, { titulo: "Zonas sensibles", alto: lineas.length * 4 + 2 }, (x, y) => {
      fijarTexto(pdf, { tamano: 8.5, color: SUAVE });
      lineas.forEach((linea, i) => pdf.text(linea, x, y + 3 + i * 4));
    });
    return;
  }

  const excedidas = zonas.filter((z) => z.estado === "excede").length;
  dibujarTabla(ctx, {
    titulo: "Zonas sensibles",
    subtitulo: `${excedidas} de ${zonas.length} ${zonas.length === 1 ? "zona supera" : "zonas superan"} su nivel de referencia. Niveles en dB(A); diferencia = recibido − referencia.`,
    columnas: COLUMNAS_ZONAS,
    filas: zonas,
    celdasDeFila: (zona, indice) => ({
      indice: String(indice + 1),
      nombre: zona.nombre,
      tipo: zona.tipo,
      calle: zona.calleNombre,
      distancia: zona.distanciaM === null ? "-" : `${numero(zona.distanciaM, 0)} m`,
      recibido: {
        texto:
          zona.estado === "sinDatos"
            ? "-"
            : zona.nivelRecibido === null
              ? "< 45"
              : numero(zona.nivelRecibido),
        peso: "semi",
        punto:
          zona.nivelRecibido === null
            ? null
            : hexARgb(obtenerColorRuido(zona.nivelRecibido).color),
      },
      referencia: zona.nivelReferencia === null ? "-" : numero(zona.nivelReferencia),
      estado: celdaEstadoZona(zona),
    }),
    nota: "Recibido es el nivel que llega al punto sumando energéticamente todas las calles, calculado con el mismo modelo y propagación del mapa; \"< 45\" indica un nivel inferior al mínimo representado. Referencia es el nivel ideal según el tipo de zona y la diferencia mostrada es recibido menos referencia (positiva = excede).",
  });
};

const dibujarMapa = (pdf, canvas, { ancho, alto }) => {
  const xDisponible = MARGEN;
  const yDisponible = ALTO_CABECERA + 5;
  const anchoDisponible = ancho - MARGEN * 2;
  const altoDisponible = alto - yDisponible - ALTO_PIE - 3;
  const relleno = 2;
  const escala = Math.min(
    (anchoDisponible - relleno * 2) / canvas.width,
    (altoDisponible - relleno * 2) / canvas.height
  );
  const anchoImagen = canvas.width * escala;
  const altoImagen = canvas.height * escala;
  const xTarjeta = xDisponible + (anchoDisponible - anchoImagen - relleno * 2) / 2;
  dibujarTarjeta(pdf, xTarjeta, yDisponible, anchoImagen + relleno * 2, altoImagen + relleno * 2);
  pdf.addImage(
    canvas.toDataURL("image/png"),
    "PNG",
    xTarjeta + relleno,
    yDisponible + relleno,
    anchoImagen,
    altoImagen,
    undefined,
    "FAST"
  );
};

export function construirInformePdf({ canvas, meta, estadisticas }) {
  const orientacion = canvas.width >= canvas.height ? "landscape" : "portrait";
  const pdf = new jsPDF({ orientation: orientacion, unit: "mm", format: "a4", compress: true });
  registrarFuentes(pdf);

  const primera =
    orientacion === "landscape"
      ? { ancho: ALTO_PAGINA, alto: ANCHO_PAGINA }
      : { ancho: ANCHO_PAGINA, alto: ALTO_PAGINA };
  const paginas = [primera];
  rellenarPagina(pdf, primera.ancho, primera.alto);
  dibujarMapa(pdf, canvas, primera);

  if (estadisticas) {
    nuevaPagina({ pdf, paginas });
    const ctx = crearContexto(pdf, paginas);
    const fechaLarga = new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
    const datos = { meta, estadisticas };
    dibujarPortada(ctx, datos, fechaLarga);
    dibujarResumen(ctx, datos);
    dibujarDistribucion(ctx, datos);
    dibujarCumplimiento(ctx, datos);
    dibujarRanking(ctx, datos);
    dibujarZonasSensibles(ctx, datos);
    dibujarTablaCalles(ctx, datos);
  }

  const fechaCorta = new Date().toLocaleDateString("es-CL");
  paginas.forEach((dimensiones, indice) => {
    pdf.setPage(indice + 1);
    dibujarCabecera(pdf, dimensiones.ancho);
    dibujarPie(pdf, dimensiones, indice + 1, paginas.length, fechaCorta);
  });

  return pdf;
}
