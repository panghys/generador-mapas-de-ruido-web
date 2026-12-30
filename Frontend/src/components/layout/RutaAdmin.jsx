import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import clientAxios from "../config/clienteAxios";

export default function RutaAdmin({ children }) {
  const [estado, setEstado] = useState("cargando");
  const [permitido, setPermitido] = useState(false);

  useEffect(() => {
    let activo = true;

    if (!localStorage.getItem("token")) {
      setEstado("sin_sesion");
      return undefined;
    }

    clientAxios
      .get("/auth/me")
      .then((response) => {
        if (!activo) return;
        const user = response.data?.data?.user;
        if (user) {
          localStorage.setItem("user", JSON.stringify(user));
          window.dispatchEvent(new Event("auth:updated"));
        }
        if (user?.admin === true) {
          setPermitido(true);
          setEstado("permitido");
        } else {
          setEstado("restringido");
        }
      })
      .catch(() => {
        if (activo) setEstado("sin_sesion");
      });

    return () => {
      activo = false;
    };
  }, []);

  if (estado === "sin_sesion") return <Navigate to="/login" replace />;
  if (estado === "restringido" || (estado === "permitido" && !permitido)) {
    return <Navigate to="/proyectos" replace />;
  }
  if (estado === "cargando") {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-xl border border-[#D8E4ED] bg-white px-5 py-3 text-sm font-semibold text-[#52697C]">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#D8E4ED] border-t-[#155B91]" />
          Verificando permisos…
        </div>
      </div>
    );
  }
  return permitido ? children : null;
}
