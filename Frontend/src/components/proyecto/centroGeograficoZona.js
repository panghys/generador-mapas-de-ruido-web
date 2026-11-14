/**
 * Calcula el punto que representa a un proyecto usando exactamente el mismo
 * criterio que publicProject.repository.js: promedio de los vértices del
 * anillo exterior del Polygon, excluyendo el último punto si cierra el anillo.
 *
 * Devuelve null cuando la zona no contiene coordenadas utilizables.
 */
export function centroGeograficoZona(zona) {
  try {
    const geo = typeof zona === "string" ? JSON.parse(zona) : zona;
    const puntos =
      geo?.type === "Polygon" && Array.isArray(geo.coordinates?.[0])
        ? geo.coordinates[0]
        : [];

    const coordenadas = puntos.filter(
      (punto) =>
        Array.isArray(punto) &&
        Number.isFinite(punto[0]) &&
        Number.isFinite(punto[1])
    );

    if (
      coordenadas.length > 1 &&
      coordenadas[0][0] === coordenadas.at(-1)[0] &&
      coordenadas[0][1] === coordenadas.at(-1)[1]
    ) {
      coordenadas.pop();
    }

    if (!coordenadas.length) return null;

    return {
      lat:
        coordenadas.reduce((suma, punto) => suma + punto[1], 0) /
        coordenadas.length,
      lng:
        coordenadas.reduce((suma, punto) => suma + punto[0], 0) /
        coordenadas.length,
    };
  } catch {
    return null;
  }
}
