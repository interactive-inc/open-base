import { systemAuditEvents } from "@/database/schema/system/audit/audit"
import {
  systemPrincipals,
  systemMachineCredentials,
} from "@/database/schema/system/identity/system-principal"
import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  foreignKey,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { companyOrganizations } from "@/database/schema/company/revision/journal"
import { employees } from "@/database/schema/company/workforce/employee"
import { systemAccounts } from "@/database/schema/system/identity/system-core"

export const appEvents = sqliteTable(
  "app_events",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    sequence: integer("sequence").notNull(),
    commandId: text("command_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    actorAccountId: text("actor_account_id").notNull(),
    actorJson: text("actor_json").notNull(),
    reason: text("reason").notNull(),
    action: text("action").notNull(),
    recordedAt: integer("recorded_at").notNull(),
    effectiveAt: integer("effective_at").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.sequence] }),
    foreignKey({ columns: [t.organizationId], foreignColumns: [companyOrganizations.id] }),
    foreignKey({ columns: [t.actorAccountId], foreignColumns: [systemAccounts.id] }),
    uniqueIndex("app_events_unique_command").on(t.organizationId, t.appId, t.commandId),
  ],
)

export const appVersions = sqliteTable(
  "app_versions",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    version: integer("version").notNull(),
    sequence: integer("sequence").notNull(),
    definitionJson: text("definition_json").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.version] }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.sequence],
      foreignColumns: [appEvents.organizationId, appEvents.appId, appEvents.sequence],
    }),
  ],
)

export const appPublications = sqliteTable(
  "app_publications",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    version: integer("version").notNull(),
    sequence: integer("sequence").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.version] }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.sequence],
      foreignColumns: [appEvents.organizationId, appEvents.appId, appEvents.sequence],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [appVersions.organizationId, appVersions.appId, appVersions.version],
    }),
  ],
)

export const appFields = sqliteTable(
  "app_fields",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    version: integer("version").notNull(),
    fieldId: text("field_id").notNull(),
    kind: text("kind").notNull(),
    capacity: integer("capacity").notNull(),
    targetId: text("target_id"),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId] }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [appVersions.organizationId, appVersions.appId, appVersions.version],
    }),
  ],
)

export const appRecords = sqliteTable(
  "app_records",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    revision: integer("revision").notNull(),
    sequence: integer("sequence").notNull(),
    ownerId: text("owner_id"),
    state: text("state").notNull(),
    valuesJson: text("values_json").notNull(),
    createdAt: integer("created_at").notNull(),
    endedAt: integer("ended_at"),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.collectionId, t.recordId] }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.sequence],
      foreignColumns: [appEvents.organizationId, appEvents.appId, appEvents.sequence],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [
        appPublications.organizationId,
        appPublications.appId,
        appPublications.version,
      ],
    }),
    foreignKey({ columns: [t.ownerId], foreignColumns: [employees.id] }),
    index("app_records_owner").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.ownerId,
      t.state,
      t.recordId,
    ),
    uniqueIndex("app_records_unique_version").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
    ),
  ],
)

export const appValues = sqliteTable(
  "app_values",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    fieldId: text("field_id").notNull(),
    scalar: text("scalar").notNull(),
    numericValue: real("numeric_value"),
    claim: text("claim"),
  },
  (t) => [
    primaryKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId, t.version, t.fieldId],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId, t.version],
      foreignColumns: [
        appRecords.organizationId,
        appRecords.appId,
        appRecords.collectionId,
        appRecords.recordId,
        appRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        appFields.organizationId,
        appFields.appId,
        appFields.collectionId,
        appFields.version,
        appFields.fieldId,
      ],
    }),
    uniqueIndex("app_values_unique_claim").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.claim,
    ),
    uniqueIndex("app_values_lookup").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.fieldId,
    ),
    index("app_values_text").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.scalar,
      t.recordId,
    ),
    index("app_values_number").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.numericValue,
      t.recordId,
    ),
  ],
)

export const appRecordLinks = sqliteTable(
  "app_record_links",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    fieldId: text("field_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    targetId: text("target_id").notNull(),
    targetRecordId: text("target_record_id").notNull(),
  },
  (t) => [
    primaryKey({
      columns: [
        t.organizationId,
        t.appId,
        t.collectionId,
        t.recordId,
        t.version,
        t.fieldId,
        t.ordinal,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId, t.version],
      foreignColumns: [
        appRecords.organizationId,
        appRecords.appId,
        appRecords.collectionId,
        appRecords.recordId,
        appRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        appFields.organizationId,
        appFields.appId,
        appFields.collectionId,
        appFields.version,
        appFields.fieldId,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.targetId, t.targetRecordId],
      foreignColumns: [
        appRecords.organizationId,
        appRecords.appId,
        appRecords.collectionId,
        appRecords.recordId,
      ],
    }),
    uniqueIndex("app_record_links_unique_target").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
      t.fieldId,
      t.targetRecordId,
    ),
    index("app_record_links_reverse").on(
      t.organizationId,
      t.appId,
      t.targetId,
      t.targetRecordId,
      t.collectionId,
      t.fieldId,
    ),
  ],
)

export const appEmployeeLinks = sqliteTable(
  "app_employee_links",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    version: integer("version").notNull(),
    fieldId: text("field_id").notNull(),
    ordinal: integer("ordinal").notNull(),
    employeeId: text("employee_id").notNull(),
  },
  (t) => [
    primaryKey({
      columns: [
        t.organizationId,
        t.appId,
        t.collectionId,
        t.recordId,
        t.version,
        t.fieldId,
        t.ordinal,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId, t.version],
      foreignColumns: [
        appRecords.organizationId,
        appRecords.appId,
        appRecords.collectionId,
        appRecords.recordId,
        appRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        appFields.organizationId,
        appFields.appId,
        appFields.collectionId,
        appFields.version,
        appFields.fieldId,
      ],
    }),
    foreignKey({ columns: [t.employeeId], foreignColumns: [employees.id] }),
    uniqueIndex("app_employee_links_unique_target").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
      t.fieldId,
      t.employeeId,
    ),
    index("app_employee_links_reverse").on(
      t.organizationId,
      t.appId,
      t.employeeId,
      t.collectionId,
      t.fieldId,
    ),
  ],
)

export const appMigrationRows = sqliteTable(
  "app_migration_rows",
  {
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    sequence: integer("sequence").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.appId, t.collectionId, t.recordId, t.sequence] }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.sequence],
      foreignColumns: [appEvents.organizationId, appEvents.appId, appEvents.sequence],
    }),
  ],
)

export const appAgentGrants = sqliteTable(
  "app_agent_grants",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    version: integer("version").notNull(),
    collectionId: text("collection_id"),
    principalId: text("principal_id")
      .notNull()
      .references(() => systemPrincipals.id),
    credentialId: text("credential_id")
      .notNull()
      .unique()
      .references(() => systemMachineCredentials.id),
    sponsorId: text("sponsor_id")
      .notNull()
      .references(() => systemAccounts.id),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    tokenVersion: integer("token_version").notNull(),
    mode: text("mode").notNull(),
    operations: text("operations").notNull(),
    channel: text("channel").notNull(),
    reason: text("reason").notNull(),
    issuedAt: integer("issued_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [
        appPublications.organizationId,
        appPublications.appId,
        appPublications.version,
      ],
    }),
  ],
)
export const appAgentRevocations = sqliteTable("app_agent_revocations", {
  grantId: text("grant_id")
    .primaryKey()
    .references(() => appAgentGrants.id),
  actorId: text("actor_id")
    .notNull()
    .references(() => systemAccounts.id),
  reason: text("reason").notNull(),
  revokedAt: integer("revoked_at").notNull(),
})

export const appAuditQueue = sqliteTable("app_audit_queue", {
  sequence: integer("sequence").primaryKey({ autoIncrement: true }),
  eventId: text("event_id")
    .notNull()
    .unique()
    .references(() => systemAuditEvents.eventId),
  envelope: text("envelope").notNull(),
  queuedAt: integer("queued_at").notNull(),
})
export const appAuditReceipts = sqliteTable("app_audit_receipts", {
  sequence: integer("sequence")
    .primaryKey()
    .references(() => appAuditQueue.sequence),
  digest: text("digest").notNull(),
  signature: text("signature").notNull(),
  receivedAt: integer("received_at").notNull(),
})

export const appHistoryExceptions = sqliteTable(
  "app_history_exceptions",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    appId: text("app_id").notNull(),
    collectionId: text("collection_id").notNull(),
    recordId: text("record_id").notNull(),
    recordSequence: integer("record_sequence").notNull(),
    issuer: text("issuer")
      .notNull()
      .references(() => systemAccounts.id),
    recipient: text("recipient")
      .notNull()
      .references(() => systemAccounts.id),
    incident: text("incident").notNull(),
    reason: text("reason").notNull(),
    issuedAt: integer("issued_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [
    index("app_history_exceptions_expiry").on(t.expiresAt, t.id),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId],
      foreignColumns: [
        appRecords.organizationId,
        appRecords.appId,
        appRecords.collectionId,
        appRecords.recordId,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.recordSequence],
      foreignColumns: [appEvents.organizationId, appEvents.appId, appEvents.sequence],
    }),
  ],
)
export const appExceptionActions = sqliteTable(
  "app_exception_actions",
  {
    exceptionId: text("exception_id")
      .notNull()
      .references(() => appHistoryExceptions.id),
    action: text("action").notNull(),
    actor: text("actor")
      .notNull()
      .references(() => systemAccounts.id),
    reason: text("reason").notNull(),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.exceptionId, t.action] })],
)
export const appAuditVerification = sqliteTable("app_audit_verification", {
  id: integer("id").primaryKey(),
  cursor: integer("cursor").notNull(),
  highWater: integer("high_water").notNull(),
  failed: integer("failed").notNull(),
  checkedAt: integer("checked_at").notNull(),
})
