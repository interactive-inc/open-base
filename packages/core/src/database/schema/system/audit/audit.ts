import type { SystemAuditOutcome } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import type { auditDisclosurePolicySchema } from "@open-base/core/system/audit/domain/schemas/audit/system-audit-disclosure-policy.schema"
import type { z } from "zod"
import { sql } from "drizzle-orm"
import type { InferSelectModel } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"

/** AccountEntity lifecycle後も残るappend-onlyなsecurity audit envelope。 */
export const systemAuditEvents = sqliteTable(
  "system_audit_events",
  {
    eventId: text("event_id").primaryKey(),
    actorAccountId: text("actor_account_id"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    outcome: text("outcome").notNull().$type<SystemAuditOutcome>(),
    reasonCode: text("reason_code"),
    authorizationJson: text("authorization_json"),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    metadataJson: text("metadata_json"),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("system_audit_events_actor_idx").on(table.actorAccountId, table.occurredAt),
    index("system_audit_events_action_idx").on(table.action, table.occurredAt),
    index("system_audit_events_target_idx").on(table.targetType, table.targetId, table.occurredAt),
    index("system_audit_events_outcome_idx").on(table.outcome, table.occurredAt),
    check("system_audit_events_action_length", sql`length(${table.action}) BETWEEN 3 AND 200`),
    check(
      "system_audit_events_target_type_length",
      sql`length(${table.targetType}) BETWEEN 1 AND 200`,
    ),
    check(
      "system_audit_events_outcome",
      sql`${table.outcome} IN ('succeeded', 'denied', 'failed')`,
    ),
    check(
      "system_audit_events_authorization_json",
      sql`${table.authorizationJson} IS NULL OR json_valid(${table.authorizationJson})`,
    ),
    check(
      "system_audit_events_before_json",
      sql`${table.beforeJson} IS NULL OR json_valid(${table.beforeJson})`,
    ),
    check(
      "system_audit_events_after_json",
      sql`${table.afterJson} IS NULL OR json_valid(${table.afterJson})`,
    ),
    check(
      "system_audit_events_metadata_json",
      sql`${table.metadataJson} IS NULL OR json_valid(${table.metadataJson})`,
    ),
  ],
)

export type SystemAuditEventRow = InferSelectModel<typeof systemAuditEvents>
/** 監査の開示条件はscopeごとの変更不能な版を正本とする。 */
export const systemAuditDisclosurePolicyRevisions = sqliteTable(
  "system_audit_disclosure_policy_revisions",
  {
    id: text("id").primaryKey().notNull(),
    scope: text("scope").notNull(),
    revision: integer("revision").notNull(),
    commandId: text("command_id").notNull().unique(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    allowedFields: text("allowed_fields_json", { mode: "json" })
      .notNull()
      .$type<z.output<typeof auditDisclosurePolicySchema>["allowedFields"]>(),
    allowedTargetTypes: text("allowed_target_types_json", { mode: "json" }).$type<
      ReadonlyArray<string>
    >(),
    allowedPurposes: text("allowed_purposes_json", { mode: "json" }).$type<ReadonlyArray<string>>(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    reason: text("reason").notNull(),
    actorAccountId: text("actor_account_id")
      .notNull()
      .references(() => systemAccounts.id, { onDelete: "restrict" }),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
    auditEventId: text("audit_event_id")
      .notNull()
      .unique()
      .references(() => systemAuditEvents.eventId, { onDelete: "restrict" }),
  },
  (table) => [
    uniqueIndex("system_audit_disclosure_scope_revision_uniq").on(table.scope, table.revision),
    check("system_audit_disclosure_revision", sql`${table.revision} > 0`),
    check(
      "system_audit_disclosure_expiry",
      sql`${table.expiresAt} IS NULL OR ${table.expiresAt} > ${table.recordedAt}`,
    ),
  ],
)
