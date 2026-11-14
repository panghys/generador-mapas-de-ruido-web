import test from "node:test";
import assert from "node:assert/strict";

import { centroGeograficoZona } from "./centroGeograficoZona.js";

test("calcula el promedio del anillo exterior e ignora el vértice de cierre", () => {
  const zona = {
    type: "Polygon",
    coordinates: [[
      [-73, -39],
      [-71, -39],
      [-71, -37],
      [-73, -37],
      [-73, -39],
    ]],
  };

  assert.deepEqual(centroGeograficoZona(zona), { lat: -38, lng: -72 });
});

test("acepta GeoJSON serializado", () => {
  const zona = JSON.stringify({
    type: "Polygon",
    coordinates: [[[ -74, -40 ], [ -72, -40 ], [ -72, -38 ], [ -74, -38 ]]],
  });

  assert.deepEqual(centroGeograficoZona(zona), { lat: -39, lng: -73 });
});

test("omite coordenadas inválidas y devuelve null si no queda ninguna", () => {
  const zona = {
    type: "Polygon",
    coordinates: [[ ["-73", -39], [NaN, -38], [undefined, 2] ]],
  };

  assert.equal(centroGeograficoZona(zona), null);
});

test("devuelve null para geometrías no Polygon o GeoJSON mal formado", () => {
  assert.equal(
    centroGeograficoZona({ type: "LineString", coordinates: [[-73, -39]] }),
    null
  );
  assert.equal(centroGeograficoZona("{esto no es JSON"), null);
  assert.equal(centroGeograficoZona(null), null);
});
