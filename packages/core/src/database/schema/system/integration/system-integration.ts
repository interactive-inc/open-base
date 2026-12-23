import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { uuidCheckPredicate } from "@open-base/core/database/schema/system/integration/uuid-check-predicate"

export const systemConnectors = sqliteTable(
  "system_connectors",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    direction: text("direction", { enum: ["inbound", "outbound", "bidirectional"] }).notNull(),
    transport: text("transport", { enum: ["api", "file", "webhook"] }).notNull(),
    status: text("status", { enum: ["active", "disabled"] }).notNull(),
    revision: integer("revision").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("system_connectors_status_idx").on(table.status, table.key),
    check("system_connectors_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check("system_connectors_id_uuid", sql.raw(uuidCheckPredicate("id"))),
    check("system_connectors_key_length", sql`length(${table.key}) BETWEEN 1 AND 63`),
    check("system_connectors_name", sql`length(${table.name}) BETWEEN 1 AND 200`),
    check("system_connectors_revision", sql`${table.revision} >= 1`),
    check("system_connectors_chronology", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)
