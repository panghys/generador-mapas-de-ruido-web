import { DataTypes } from "sequelize";
import { sequelize } from "./database.js";

/** Añade los campos de rango horario sin borrar registros existentes. */
export async function ensureProjectTimeRangeColumns() {
  const qi = sequelize.getQueryInterface();
  const columnas = await qi.describeTable("projects");
  if (!columnas.horaInicio) {
    await qi.addColumn("projects", "horaInicio", {
      type: DataTypes.STRING,
      allowNull: true,
    });
    console.log("Columna projects.horaInicio creada");
  }
  if (!columnas.horaFin) {
    await qi.addColumn("projects", "horaFin", {
      type: DataTypes.STRING,
      allowNull: true,
    });
    console.log("Columna projects.horaFin creada");
  }
}
