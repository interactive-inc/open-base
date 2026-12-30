import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

/** 別に配備したアプリと、そのアプリが登録した権限の名前。 */
export const systemApplications = sqliteTable(
  "system_applications",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    /** 権限の名前、説明、廃止したかの一覧。 */
    accessJson: text("access_json"),
    permissionsJson: text("permissions_json").notNull(),
    revision: integer("revision").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("system_applications_key_length", sql`length(${table.key}) BETWEEN 1 AND 32`),
    check("system_applications_name_length", sql`length(${table.name}) BETWEEN 1 AND 100`),
    check(
      "system_applications_permissions",
      sql`json_valid(${table.permissionsJson}) AND json_type(${table.permissionsJson}) = 'array'`,
    ),
    check(
      "system_applications_access",
      sql`${table.accessJson} IS NULL OR (json_valid(${table.accessJson}) AND json_type(${table.accessJson}) = 'object')`,
    ),
    check("system_applications_revision", sql`${table.revision} >= 1`),
    check("system_applications_chronology", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)
