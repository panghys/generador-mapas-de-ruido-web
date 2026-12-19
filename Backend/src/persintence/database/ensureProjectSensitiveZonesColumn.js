import { DataTypes } from "sequelize";
import { sequelize } from "./database.js";

/** Añade la columna sin borrar registros existentes. */
export async function ensureProjectSensitiveZonesColumn() {
  const qi = sequelize.getQueryInterface();
  const columnas = await qi.describeTable("projects");
  if (!columnas.zonasSensibles) {
    await qi.addColumn("projects", "zonasSensibles", {
      type: DataTypes.JSON,
      allowNull: true,
    });
    console.log("Columna projects.zonasSensibles creada");
  }
}
