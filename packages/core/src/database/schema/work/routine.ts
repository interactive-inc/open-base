import { sqliteTable, text, integer, primaryKey, unique, foreignKey } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { systemPrincipals } from "@open-base/core/database/schema/system/identity/system-principal"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"

export const routineDefinitions = sqliteTable(
  "routine_definitions",
  {
    id: text("id").notNull(),
    slug: text("slug").notNull(),
    revision: integer("revision").notNull(),
    agentId: text("agent_id").references(() => systemPrincipals.id),
    ownerEmployeeId: text("owner_employee_id")
      .notNull()
      .references(() => employees.id),
    status: text("status").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id),
    recordedAt: text("recorded_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.slug, t.revision] }), unique().on(t.id, t.revision)],
)

export const routineRuns = sqliteTable(
  "routine_runs",
  {
    reporterAccountId: text("reporter_account_id")
      .notNull()
      .references(() => systemAccounts.id),
    agentId: text("agent_id").references(() => systemPrincipals.id),
    id: text("id").notNull(),
    definitionId: text("definition_id").notNull(),
    definitionRevision: integer("definition_revision").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    receivedAt: text("received_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.reporterAccountId, t.id] }),
    foreignKey({
      columns: [t.definitionId, t.definitionRevision],
      foreignColumns: [routineDefinitions.id, routineDefinitions.revision],
    }),
  ],
)
