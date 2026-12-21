import axios from "axios";

// Quita cualquier "/" final de la URL del backend, así no importa si el .env
// la define con o sin slash al final (evita "http://host//api/...")
const backendUrl = (import.meta.env.VITE_BACKEND_URL || "").replace(/\/+$/, "");

const clientAxios = axios.create({
  baseURL: `${backendUrl}/api`,
});

clientAxios.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

clientAxios.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    const sessionCodes = ["ACCOUNT_SUSPENDED", "INVALID_TOKEN", "USER_NOT_FOUND"];

    if (status === 401 || sessionCodes.includes(code)) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.dispatchEvent(new Event("auth:updated"));

      if (!window.location.pathname.startsWith("/login")) {
        const suffix = code === "ACCOUNT_SUSPENDED" ? "?motivo=suspendida" : "";
        window.location.replace(`/login${suffix}`);
      }
    }

    return Promise.reject(error);
  }
);

export default clientAxios;