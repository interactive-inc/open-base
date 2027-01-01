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
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { employees } from "@open-base/core/database/schema/company/revision/today"

export const projectRecords = sqliteTable(
  "project_records",
  {
    id: text("id").primaryKey().notNull(),
    kind: text("kind").notNull(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique().on(t.id, t.kind),
    index("project_records_by_employee").on(t.employeeId, t.kind, t.id),
  ],
)

export const projectRevisions = sqliteTable(
  "project_revisions",
  {
    recordId: text("record_id")
      .notNull()
      .references(() => projectRecords.id, { onDelete: "restrict" }),
    revision: integer("revision").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    reason: text("reason"),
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
    index("project_members")
      .on(t.recordId, t.revision)
      .where(sql`json_extract(${t.snapshotJson}, '$.member_employee_ids') IS NOT NULL`),
    index("project_revisions_by_customer").on(t.customerId),
    index("project_opportunity")
      .on(sql`json_extract(${t.snapshotJson}, '$.opportunity_id')`)
      .where(sql`json_extract(${t.snapshotJson}, '$.opportunity_id') IS NOT NULL`),
    index("project_status")
      .on(sql`json_extract(${t.snapshotJson}, '$.status')`, t.recordId)
      .where(sql`json_extract(${t.snapshotJson}, '$.kind') = 'project'`),
    index("project_effort_day").on(sql`json_extract(${t.snapshotJson}, '$.worked_on')`),
    foreignKey({
      columns: [t.projectId, t.projectKind],
      foreignColumns: [projectRecords.id, projectRecords.kind],
    }),
    primaryKey({ columns: [t.recordId, t.revision] }),
    unique().on(t.actorAccountId, t.idempotencyKey),
  ],
)
