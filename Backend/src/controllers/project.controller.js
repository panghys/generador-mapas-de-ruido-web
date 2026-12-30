import {
  getProjectsByUser_,
  createProject_,
  getProject_,
  updateProject_,
  deleteProject_,
} from "../persintence/repository/project.repository.js";

const TIPOS_ZONA_SENSIBLE = new Set(["colegio", "hospital", "sala_cuna"]);
const MAX_ZONAS_SENSIBLES = 100;
const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function validarRangoTiempo(horaInicio, horaFin) {
  if (typeof horaInicio !== "string" || typeof horaFin !== "string") {
    return "Debes seleccionar una hora de inicio y una hora de término.";
  }
  const inicio = horaInicio.trim();
  const fin = horaFin.trim();
  if (!FORMATO_HORA.test(inicio) || !FORMATO_HORA.test(fin)) {
    return "El rango de tiempo debe usar horas válidas en formato HH:MM.";
  }
  if (inicio >= fin) {
    return "El rango de tiempo no es válido: la hora de inicio debe ser anterior a la hora de término.";
  }
  return null;
}

function normalizarZonasSensibles(zonas) {
  if (!Array.isArray(zonas)) {
    throw new Error("zonasSensibles debe ser un arreglo.");
  }
  if (zonas.length > MAX_ZONAS_SENSIBLES) {
    throw new Error(`Se permiten como máximo ${MAX_ZONAS_SENSIBLES} zonas sensibles por proyecto.`);
  }

  return zonas.map((zona, indice) => {
    if (!zona || typeof zona !== "object") {
      throw new Error(`La zona sensible ${indice + 1} no es válida.`);
    }

    const tipo = String(zona.tipo ?? "").trim();
    if (!TIPOS_ZONA_SENSIBLE.has(tipo)) {
      throw new Error(`La zona sensible ${indice + 1} tiene un tipo no permitido.`);
    }

    const nombre = String(zona.nombre ?? "").trim();
    if (!nombre) {
      throw new Error(`La zona sensible ${indice + 1} requiere un nombre.`);
    }
    if (nombre.length > 60) {
      throw new Error(`El nombre de la zona sensible ${indice + 1} no puede superar los 60 caracteres.`);
    }

    const lat = Number(zona.lat);
    const lng = Number(zona.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new Error(`La zona sensible ${indice + 1} tiene coordenadas inválidas.`);
    }

    const id = typeof zona.id === "string" || typeof zona.id === "number"
      ? String(zona.id).trim().slice(0, 64)
      : "";

    return { ...(id ? { id } : {}), nombre, tipo, lat, lng };
  });
}

export function getProjects(req, res) {
  getProjectsByUser_(req.user.id).then(
    (data) => res.status(200).json({ status: true, data }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function createProject(req, res) {
  const { nombre, descripcion, region, comuna, estado, modeloCalculo = "RLS90" } = req.body;

  if (!["RLS90", "CNOSSOS"].includes(modeloCalculo)) {
    return res.status(400).json({ status: false, error: "El modelo de cálculo debe ser RLS90 o CNOSSOS." });
  }

  const project = {
    nombre,
    descripcion,
    region,
    comuna,
    estado: estado || "borrador",
    modeloCalculo,
    usuario_id: req.user.id, // viene del JWT verificado, no del body
  };

  createProject_(project).then(
    (data) => res.status(200).json({ status: true, data }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function getProject(req, res) {
  const { id } = req.params;
  getProject_(id, req.user.id, req.user.admin === true).then(
    (data) => {
      if (!data) return res.status(404).json({ status: false, error: "Proyecto no encontrado" });
      res.status(200).json({ status: true, data });
    },
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function updateProject(req, res) {
  const { id } = req.params;
  const {
    nombre,
    descripcion,
    region,
    comuna,
    estado,
    zona,
    zonasSensibles,
    es_publico,
    horaInicio,
    horaFin,
  } = req.body;

  // Actualización parcial: solo se tocan los campos que vinieron en el body.
  // "zona" acepta null explícito (para borrar la zona delimitada).
  const cambios = {};
  if (nombre !== undefined) cambios.nombre = nombre;
  if (descripcion !== undefined) cambios.descripcion = descripcion;
  if (region !== undefined) cambios.region = region;
  if (comuna !== undefined) cambios.comuna = comuna;
  if (estado !== undefined) cambios.estado = estado;
  if (es_publico !== undefined) {
    if (typeof es_publico !== "boolean") return res.status(400).json({ status: false, error: "es_publico debe ser booleano." });
    cambios.es_publico = es_publico;
  }
  if (zona !== undefined) cambios.zona = zona;
  if (zonasSensibles !== undefined) {
    try {
      cambios.zonasSensibles = normalizarZonasSensibles(zonasSensibles);
    } catch (error) {
      return res.status(400).json({ status: false, error: error.message });
    }
  }
  if (horaInicio !== undefined || horaFin !== undefined) {
    const errorRango = validarRangoTiempo(horaInicio, horaFin);
    if (errorRango) {
      return res.status(400).json({ status: false, error: errorRango });
    }
    cambios.horaInicio = horaInicio.trim();
    cambios.horaFin = horaFin.trim();
  }

  updateProject_(id, req.user.id, cambios).then(
    (data) => res.status(200).json({ status: true, data }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function deleteProject(req, res) {
  const { id } = req.params;
  deleteProject_(id, req.user.id).then(
    (msg) => res.status(200).json({ status: true, msg }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

import {
  getCollaborators_,
  addCollaboratorByEmail_,
  removeCollaborator_,
} from "../persintence/repository/project.repository.js";

export function getCollaborators(req, res) {
  const { id } = req.params;
  getCollaborators_(id, req.user.id).then(
    (data) => res.status(200).json({ status: true, data }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function addCollaborator(req, res) {
  const { id } = req.params;
  const { mail, rol } = req.body;

  if (!mail) {
    return res.status(400).json({ status: false, error: "El correo es requerido" });
  }

  addCollaboratorByEmail_(id, req.user.id, mail, rol || "editor").then(
    (data) => res.status(201).json({ status: true, data, msg: "Colaborador agregado exitosamente" }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}

export function removeCollaborator(req, res) {
  const { id, userId } = req.params;
  removeCollaborator_(id, req.user.id, userId).then(
    (msg) => res.status(200).json({ status: true, msg }),
    (error) => res.status(400).json({ status: false, error: error.message })
  );
}