import { DataTypes } from "sequelize";
import { sequelize } from "./database.js";

export async function ensureUserAdminColumns() {
  const queryInterface = sequelize.getQueryInterface();
  const tables = await queryInterface.showAllTables();
  const exists = tables.some((table) => {
    const name = typeof table === "string" ? table : table.tableName || Object.values(table)[0];
    return typeof name === "string" && name.toLowerCase() === "users";
  });
  if (!exists) return;

  const ensureColumn = async (columnName, definition) => {
    const columns = await queryInterface.describeTable("users");
    if (Object.keys(columns).some((column) => column.toLowerCase() === columnName.toLowerCase())) return;
    try {
      await queryInterface.addColumn("users", columnName, definition);
    } catch (error) {
      if (error.original?.errno === 1060 || error.parent?.errno === 1060) return;
      throw error;
    }
  };

  await ensureColumn("admin", {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  });
  await ensureColumn("activo", {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  });

  await sequelize.query("UPDATE users SET admin = 0 WHERE admin IS NULL");
  await sequelize.query("UPDATE users SET activo = 1 WHERE activo IS NULL");
}
