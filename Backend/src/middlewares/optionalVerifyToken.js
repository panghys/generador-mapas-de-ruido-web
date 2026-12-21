import jwt from "jsonwebtoken";
import { User } from "../persintence/models/User.js";

// Permite consultar los mapas sin iniciar sesión, pero identifica al usuario
// cuando la petición pública incluye un JWT válido.
export async function optionalVerifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const [scheme, token] = typeof authHeader === "string"
    ? authHeader.split(" ")
    : [];

  if (scheme?.toLowerCase() === "bearer" && token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findByPk(decoded.id, {
        attributes: ["id", "name", "mail", "admin", "activo", "provider"],
      });
      req.user = user && user.activo
        ? {
            id: user.id,
            name: user.name,
            mail: user.mail,
            admin: Boolean(user.admin),
            activo: Boolean(user.activo),
            provider: user.provider,
          }
        : null;
    } catch {
      req.user = null;
    }
  }

  next();
}
