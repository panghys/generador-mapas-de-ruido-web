export function verificarAdmin(req, res, next) {
  if (req.user?.admin !== true) {
    return res.status(403).json({
      status: false,
      error: "Acceso restringido a administradores",
    });
  }
  return next();
}
