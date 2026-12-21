import clientAxios from "../config/clienteAxios";

export const getMetrics = () => clientAxios.get("/admin/metrics");
export const getUsers = (params) => clientAxios.get("/admin/users", { params });
export const updateUserRole = (id, admin) =>
  clientAxios.patch(`/admin/users/${id}/role`, { admin });
export const updateUserStatus = (id, activo) =>
  clientAxios.patch(`/admin/users/${id}/status`, { activo });
export const getProjects = (params) => clientAxios.get("/admin/projects", { params });
export const updateProjectModeration = (id, payload) =>
  clientAxios.patch(`/admin/projects/${id}`, payload);
export const deleteProject = (id) => clientAxios.delete(`/admin/projects/${id}`);
