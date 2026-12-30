import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import http from "http";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carga el .env de la raíz de manera infalible
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });
dotenv.config();

import app from "./app.js";
import { initSocket } from "./socket.js";
import { sequelize } from "./persintence/database/database.js";
import { ensureStreetNoiseColumns } from "./persintence/database/ensureStreetNoiseColumns.js";
import { ensureProjectVisibilityColumn } from "./persintence/database/ensureProjectVisibilityColumn.js";
import { ensureProjectSensitiveZonesColumn } from "./persintence/database/ensureProjectSensitiveZonesColumn.js";
import { ensureProjectTimeRangeColumns } from "./persintence/database/ensureProjectTimeRangeColumns.js";
import { ensureUserAdminColumns } from "./persintence/database/ensureUserAdminColumns.js";

async function main() {
  await ensureStreetNoiseColumns();
  await sequelize.sync({ force: false });
  await ensureUserAdminColumns();
  await ensureProjectVisibilityColumn();
  await ensureProjectSensitiveZonesColumn();
  await ensureProjectTimeRangeColumns();

  const port = process.env.PORT || 4003;

  // Envolver Express en el servidor HTTP nativo para habilitar WebSockets
  const server = http.createServer(app);

  // Inicializar Socket.io sobre el servidor
  initSocket(server);

  server.listen(port, "0.0.0.0", () => {
    console.log(`el server esta corriendo en: http://0.0.0.0:${port}`);
  });
}

main();