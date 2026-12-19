import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  foreignKey,
} from "drizzle-orm/sqlite-core"
import { sql } from "drizzle-orm"
import { systemAccounts } from "@/database/schema/system/identity/system-core"
import { employees } from "@/database/schema/company/workforce/employee"

export const clientProjectRecords = sqliteTable(
  "client_project_records",
  {
    id: text("id").primaryKey().notNull(),
    kind: text("kind").notNull(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
  },
  (t) => [unique().on(t.id, t.kind)],
)

export const clientProjectRevisions = sqliteTable(
  "client_project_revisions",
  {
    recordId: text("record_id")
      .notNull()
      .references(() => clientProjectRecords.id, { onDelete: "restrict" }),
    revision: integer("revision").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    reason: text("reason").notNull(),
    recordedAt: text("recorded_at").notNull(),
    requestId: text("request_id").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    customerId: text("customer_id").generatedAlwaysAs(
      sql`(json_extract(snapshot_json, '$.customer_id'))`,
    ),
    projectId: text("project_id").generatedAlwaysAs(
      sql`(json_extract(snapshot_json, '$.project_id'))`,
    ),
    ownerEmployeeId: text("owner_employee_id")
      .generatedAlwaysAs(sql`(json_extract(snapshot_json, '$.owner_employee_id'))`)
      .references(() => employees.id),
    projectKind: text("project_kind").generatedAlwaysAs(sql`('project')`),
  },
  (t) => [
    index("project_order_line").on(
      sql`json_extract(${t.snapshotJson},'$.allocation.order_id')`,
      sql`json_extract(${t.snapshotJson},'$.allocation.line_number')`,
    ),
    foreignKey({
      columns: [t.projectId, t.projectKind],
      foreignColumns: [clientProjectRecords.id, clientProjectRecords.kind],
    }),
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)
