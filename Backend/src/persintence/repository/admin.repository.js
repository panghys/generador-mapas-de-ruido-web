import { Op } from "sequelize";
import { sequelize } from "../database/database.js";
import { User } from "../models/User.js";
import { Project } from "../models/Project.js";
import { Street } from "../models/Street.js";
import { ProjectCollaborator } from "../models/ProjectCollaborator.js";
import { ProjectRating } from "../models/ProjectRating.js";
import { sanitizeUser } from "../../services/sanitizeUser.js";

function pagination(value, fallback, max = 100) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

export function parseBooleanFilter(value) {
  if (value === undefined) return undefined;
  if (value !== "true" && value !== "false") return null;
  return value === "true";
}

export async function getMetrics() {
  const [totalUsuarios, usuariosActivos, usuariosSuspendidos, totalAdmins, totalProyectos,
    proyectosPublicos, proyectosPrivados, totalCalles] = await Promise.all([
    User.count(),
    User.count({ where: { activo: true } }),
    User.count({ where: { activo: false } }),
    User.count({ where: { admin: true } }),
    Project.count(),
    Project.count({ where: { es_publico: true } }),
    Project.count({ where: { es_publico: false } }),
    Street.count(),
  ]);
  const proyectosRecientes = await Project.findAll({
    attributes: ["id", "nombre", "estado", "es_publico", "fecha_modificacion"],
    include: [{ model: User, as: "propietario", attributes: ["id", "name", "mail"] }],
    order: [["fecha_modificacion", "DESC"]],
    limit: 5,
  });
  return {
    totalUsuarios,
    usuariosActivos,
    usuariosSuspendidos,
    totalAdmins,
    totalProyectos,
    proyectosPublicos,
    proyectosPrivados,
    totalCalles,
    proyectosRecientes,
  };
}

export async function listUsers(query) {
  const page = pagination(query.page, 1, Number.MAX_SAFE_INTEGER);
  const limit = pagination(query.limit, 20);
  const where = {};
  if (query.search) {
    where[Op.or] = [
      { name: { [Op.like]: `%${query.search}%` } },
      { mail: { [Op.like]: `%${query.search}%` } },
    ];
  }
  const admin = parseBooleanFilter(query.admin);
  const activo = parseBooleanFilter(query.activo);
  if (admin !== undefined) {
    if (admin === null) throw new Error("admin debe ser true o false");
    where.admin = admin;
  }
  if (activo !== undefined) {
    if (activo === null) throw new Error("activo debe ser true o false");
    where.activo = activo;
  }

  const { rows, count } = await User.findAndCountAll({
    where,
    attributes: { exclude: ["password"] },
    order: [["id", "ASC"]],
    limit,
    offset: (page - 1) * limit,
  });

  const data = await Promise.all(rows.map(async (user) => {
    const [proyectosCount, colaboracionesCount] = await Promise.all([
      Project.count({ where: { usuario_id: user.id } }),
      ProjectCollaborator.count({ where: { usuario_id: user.id } }),
    ]);
    return { ...sanitizeUser(user), proyectosCount, colaboracionesCount };
  }));
  return { data, meta: { total: count, page, limit, totalPages: Math.ceil(count / limit) } };
}

export async function setUserRole(targetId, admin) {
  const target = await User.findByPk(targetId);
  if (!target) return null;
  await target.update({ admin });
  return sanitizeUser(target);
}

export async function setUserStatus(targetId, activo) {
  const target = await User.findByPk(targetId);
  if (!target) return null;
  await target.update({ activo });
  return sanitizeUser(target);
}

export async function countActiveAdmins() {
  return User.count({ where: { admin: true, activo: true } });
}

export async function listProjects(query) {
  const page = pagination(query.page, 1, Number.MAX_SAFE_INTEGER);
  const limit = pagination(query.limit, 20);
  const where = {};
  if (query.search) {
    where[Op.or] = [
      { nombre: { [Op.like]: `%${query.search}%` } },
      { comuna: { [Op.like]: `%${query.search}%` } },
      { region: { [Op.like]: `%${query.search}%` } },
      { "$propietario.name$": { [Op.like]: `%${query.search}%` } },
      { "$propietario.mail$": { [Op.like]: `%${query.search}%` } },
    ];
  }
  const esPublico = parseBooleanFilter(query.es_publico);
  if (esPublico !== undefined) {
    if (esPublico === null) throw new Error("es_publico debe ser true o false");
    where.es_publico = esPublico;
  }
  if (query.estado) where.estado = query.estado;
  if (query.modeloCalculo) where.modeloCalculo = query.modeloCalculo;
  if (query.ownerId) where.usuario_id = query.ownerId;

  const { rows, count } = await Project.findAndCountAll({
    where,
    include: [{
      model: User,
      as: "propietario",
      attributes: ["id", "name", "mail"],
      required: false,
    }],
    distinct: true,
    order: [["fecha_modificacion", "DESC"]],
    limit,
    offset: (page - 1) * limit,
  });

  const data = await Promise.all(rows.map(async (project) => {
    const [callesCount, colaboradoresCount, valoracionesCount, valoraciones] = await Promise.all([
      Street.count({ where: { proyecto_id: project.id } }),
      ProjectCollaborator.count({ where: { proyecto_id: project.id } }),
      ProjectRating.count({ where: { proyecto_id: project.id } }),
      ProjectRating.findAll({ where: { proyecto_id: project.id }, attributes: ["puntuacion"] }),
    ]);
    const promedio = valoraciones.length
      ? valoraciones.reduce((sum, row) => sum + Number(row.puntuacion), 0) / valoraciones.length
      : null;
    const json = project.toJSON();
    return {
      ...json,
      propietario: json.propietario,
      callesCount,
      colaboradoresCount,
      valoracionesCount,
      valoracionPromedio: promedio,
    };
  }));
  return { data, meta: { total: count, page, limit, totalPages: Math.ceil(count / limit) } };
}

export async function updateProjectAdmin(projectId, cambios) {
  const project = await Project.findByPk(projectId);
  if (!project) return null;
  await project.update(cambios);
  return project;
}

export async function deleteProjectAdmin(projectId) {
  return sequelize.transaction(async (transaction) => {
    const project = await Project.findByPk(projectId, { transaction });
    if (!project) return null;
    await ProjectCollaborator.destroy({ where: { proyecto_id: projectId }, transaction });
    await ProjectRating.destroy({ where: { proyecto_id: projectId }, transaction });
    await Street.destroy({ where: { proyecto_id: projectId }, transaction });
    await Project.destroy({ where: { id: projectId }, transaction });
    return project;
  });
}
