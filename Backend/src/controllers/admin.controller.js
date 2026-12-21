import {
  getMetrics,
  listUsers,
  setUserRole,
  setUserStatus,
  countActiveAdmins,
  listProjects,
  updateProjectAdmin,
  deleteProjectAdmin,
} from "../persintence/repository/admin.repository.js";
import { User } from "../persintence/models/User.js";
import { sanitizeUser } from "../services/sanitizeUser.js";
import { desconectarUsuario, limpiarProyectoDeSalas } from "../socket.js";

export async function metrics(req, res) {
  try {
    return res.status(200).json({ status: true, data: await getMetrics() });
  } catch (error) {
    return res.status(400).json({ status: false, error: error.message });
  }
}

export async function users(req, res) {
  try {
    const result = await listUsers(req.query);
    return res.status(200).json({ status: true, data: result.data, meta: result.meta });
  } catch (error) {
    return res.status(400).json({ status: false, error: error.message });
  }
}

export async function role(req, res) {
  if (typeof req.body.admin !== "boolean") {
    return res.status(400).json({ status: false, error: "admin debe ser booleano" });
  }
  const target = await User.findByPk(req.params.id);
  if (!target) return res.status(404).json({ status: false, error: "Usuario no encontrado" });
  if (Number(req.user.id) === Number(target.id) && req.body.admin === false) {
    return res.status(400).json({ status: false, error: "No puedes quitarte tu propio rol de administrador" });
  }
  if (target.admin && target.activo && req.body.admin === false && await countActiveAdmins() <= 1) {
    return res.status(400).json({ status: false, error: "No se puede quitar el rol al único administrador activo" });
  }
  const data = await setUserRole(target.id, req.body.admin);
  return res.status(200).json({ status: true, data });
}

export async function status(req, res) {
  if (typeof req.body.activo !== "boolean") {
    return res.status(400).json({ status: false, error: "activo debe ser booleano" });
  }
  const target = await User.findByPk(req.params.id);
  if (!target) return res.status(404).json({ status: false, error: "Usuario no encontrado" });
  if (Number(req.user.id) === Number(target.id) && req.body.activo === false) {
    return res.status(400).json({ status: false, error: "No puedes suspender tu propia cuenta" });
  }
  if (target.admin && target.activo && req.body.activo === false && await countActiveAdmins() <= 1) {
    return res.status(400).json({ status: false, error: "No se puede suspender al único administrador activo" });
  }
  const data = await setUserStatus(target.id, req.body.activo);
  if (req.body.activo === false) desconectarUsuario(target.id);
  return res.status(200).json({ status: true, data });
}

export async function projects(req, res) {
  try {
    const result = await listProjects(req.query);
    return res.status(200).json({ status: true, data: result.data, meta: result.meta });
  } catch (error) {
    return res.status(400).json({ status: false, error: error.message });
  }
}

export async function patchProject(req, res) {
  const cambios = {};
  if (Object.prototype.hasOwnProperty.call(req.body, "es_publico")) {
    if (typeof req.body.es_publico !== "boolean") {
      return res.status(400).json({ status: false, error: "es_publico debe ser booleano" });
    }
    cambios.es_publico = req.body.es_publico;
  }
  if (Object.prototype.hasOwnProperty.call(req.body, "estado")) {
    if (typeof req.body.estado !== "string" || !req.body.estado.trim()) {
      return res.status(400).json({ status: false, error: "estado debe ser una cadena no vacía" });
    }
    const estadosValidos = ["borrador", "procesando", "listo", "error"];
    if (!estadosValidos.includes(req.body.estado)) {
      return res.status(400).json({ status: false, error: "estado no válido" });
    }
    cambios.estado = req.body.estado;
  }
  if (!Object.keys(cambios).length) {
    return res.status(400).json({ status: false, error: "No hay campos de moderación válidos" });
  }
  const data = await updateProjectAdmin(req.params.id, cambios);
  if (!data) return res.status(404).json({ status: false, error: "Proyecto no encontrado" });
  return res.status(200).json({ status: true, data });
}

export async function deleteProject(req, res) {
  const data = await deleteProjectAdmin(req.params.id);
  if (!data) return res.status(404).json({ status: false, error: "Proyecto no encontrado" });
  limpiarProyectoDeSalas(req.params.id);
  return res.status(200).json({ status: true, data: sanitizeUser(data) });
}
