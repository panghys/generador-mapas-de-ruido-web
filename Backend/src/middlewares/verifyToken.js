import jwt from "jsonwebtoken";
import { User } from "../persintence/models/User.js";

export async function verifyToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ status: false, error: "Token requerido" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(403).json({
      status: false,
      code: "INVALID_TOKEN",
      error: "Token inválido",
    });
  }

  try {
    const user = await User.findByPk(decoded.id, {
      attributes: ["id", "name", "mail", "admin", "activo", "provider"],
    });
    if (!user) {
      return res.status(401).json({
        status: false,
        code: "USER_NOT_FOUND",
        error: "Sesión inválida",
      });
    }
    if (!user.activo) {
      return res.status(403).json({
        status: false,
        code: "ACCOUNT_SUSPENDED",
        error: "Tu cuenta está suspendida",
      });
    }
    req.user = {
      id: user.id,
      name: user.name,
      mail: user.mail,
      admin: Boolean(user.admin),
      activo: Boolean(user.activo),
      provider: user.provider,
    };
    return next();
  } catch {
    return res.status(401).json({
      status: false,
      code: "USER_NOT_FOUND",
      error: "Sesión inválida",
    });
  }
}