import { sql } from "drizzle-orm"
import {
  check,
  index,
  sqliteTable,
  text,
  integer,
  primaryKey,
  unique,
  foreignKey,
} from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/access/identity/system-account"
import { systemPrincipals } from "@open-base/core/database/schema/access/identity/system-principal"
import { employees } from "@open-base/core/database/schema/company/revision/today"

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

export const routineHeartbeats = sqliteTable(
  "routine_heartbeats",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => systemPrincipals.id),
    definitionId: text("definition_id").notNull(),
    definitionRevision: integer("definition_revision").notNull(),
    hostId: text("host_id").notNull(),
    sequence: integer("sequence").notNull(),
    state: text("state").notNull(),
    appliedRevision: text("applied_revision"),
    lastHeartbeatAt: text("last_heartbeat_at").notNull(),
    nextReportAt: text("next_report_at").notNull(),
    stoppedAt: text("stopped_at"),
  },
  (t) => [
    foreignKey({
      columns: [t.definitionId, t.definitionRevision],
      foreignColumns: [routineDefinitions.id, routineDefinitions.revision],
    }).onDelete("cascade"),
    index("routine_heartbeats_definition").on(t.definitionId, t.definitionRevision, t.id),
    check("routine_heartbeats_revision", sql`${t.definitionRevision} > 0`),
    check("routine_heartbeats_sequence", sql`${t.sequence} BETWEEN 1 AND 9007199254740991`),
    check(
      "routine_heartbeats_state",
      sql`${t.state} IN ('starting', 'ready', 'degraded', 'stopped')`,
    ),
    check("routine_heartbeats_stop", sql`(${t.state} = 'stopped') = (${t.stoppedAt} IS NOT NULL)`),
    check("routine_heartbeats_time", sql`${t.nextReportAt} > ${t.lastHeartbeatAt}`),
  ],
)
