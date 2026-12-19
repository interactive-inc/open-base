import { systemAuditEvents } from "@open-base/core/database/schema/system/audit/audit"
import {
  systemPrincipals,
  systemMachineCredentials,
} from "@open-base/core/database/schema/system/identity/system-principal"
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
import { companyOrganizations } from "@open-base/core/database/schema/company/revision/journal"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-core"

export const collectionEvents = sqliteTable(
  "collection_events",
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
    uniqueIndex("collection_events_unique_command").on(t.organizationId, t.appId, t.commandId),
  ],
)

export const collectionVersions = sqliteTable(
  "collection_versions",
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
      foreignColumns: [
        collectionEvents.organizationId,
        collectionEvents.appId,
        collectionEvents.sequence,
      ],
    }),
  ],
)

export const collectionPublications = sqliteTable(
  "collection_publications",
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
      foreignColumns: [
        collectionEvents.organizationId,
        collectionEvents.appId,
        collectionEvents.sequence,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [
        collectionVersions.organizationId,
        collectionVersions.appId,
        collectionVersions.version,
      ],
    }),
  ],
)

export const collectionFields = sqliteTable(
  "collection_fields",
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
      foreignColumns: [
        collectionVersions.organizationId,
        collectionVersions.appId,
        collectionVersions.version,
      ],
    }),
  ],
)

export const collectionRecords = sqliteTable(
  "collection_records",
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
      foreignColumns: [
        collectionEvents.organizationId,
        collectionEvents.appId,
        collectionEvents.sequence,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.version],
      foreignColumns: [
        collectionPublications.organizationId,
        collectionPublications.appId,
        collectionPublications.version,
      ],
    }),
    foreignKey({ columns: [t.ownerId], foreignColumns: [employees.id] }),
    index("collection_records_owner").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.ownerId,
      t.state,
      t.recordId,
    ),
    uniqueIndex("collection_records_unique_version").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
    ),
  ],
)

export const collectionValues = sqliteTable(
  "collection_values",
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
        collectionRecords.organizationId,
        collectionRecords.appId,
        collectionRecords.collectionId,
        collectionRecords.recordId,
        collectionRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        collectionFields.organizationId,
        collectionFields.appId,
        collectionFields.collectionId,
        collectionFields.version,
        collectionFields.fieldId,
      ],
    }),
    uniqueIndex("collection_values_unique_claim").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.claim,
    ),
    uniqueIndex("collection_values_lookup").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.fieldId,
    ),
    index("collection_values_text").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.scalar,
      t.recordId,
    ),
    index("collection_values_number").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.fieldId,
      t.numericValue,
      t.recordId,
    ),
  ],
)

export const collectionRecordLinks = sqliteTable(
  "collection_record_links",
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
        collectionRecords.organizationId,
        collectionRecords.appId,
        collectionRecords.collectionId,
        collectionRecords.recordId,
        collectionRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        collectionFields.organizationId,
        collectionFields.appId,
        collectionFields.collectionId,
        collectionFields.version,
        collectionFields.fieldId,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.targetId, t.targetRecordId],
      foreignColumns: [
        collectionRecords.organizationId,
        collectionRecords.appId,
        collectionRecords.collectionId,
        collectionRecords.recordId,
      ],
    }),
    uniqueIndex("collection_record_links_unique_target").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
      t.fieldId,
      t.targetRecordId,
    ),
    index("collection_record_links_reverse").on(
      t.organizationId,
      t.appId,
      t.targetId,
      t.targetRecordId,
      t.collectionId,
      t.fieldId,
    ),
  ],
)

export const collectionEmployeeLinks = sqliteTable(
  "collection_employee_links",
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
        collectionRecords.organizationId,
        collectionRecords.appId,
        collectionRecords.collectionId,
        collectionRecords.recordId,
        collectionRecords.version,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.version, t.fieldId],
      foreignColumns: [
        collectionFields.organizationId,
        collectionFields.appId,
        collectionFields.collectionId,
        collectionFields.version,
        collectionFields.fieldId,
      ],
    }),
    foreignKey({ columns: [t.employeeId], foreignColumns: [employees.id] }),
    uniqueIndex("collection_employee_links_unique_target").on(
      t.organizationId,
      t.appId,
      t.collectionId,
      t.recordId,
      t.version,
      t.fieldId,
      t.employeeId,
    ),
    index("collection_employee_links_reverse").on(
      t.organizationId,
      t.appId,
      t.employeeId,
      t.collectionId,
      t.fieldId,
    ),
  ],
)

export const collectionMigrationRows = sqliteTable(
  "collection_migration_rows",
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
      foreignColumns: [
        collectionEvents.organizationId,
        collectionEvents.appId,
        collectionEvents.sequence,
      ],
    }),
  ],
)

export const collectionAgentGrants = sqliteTable(
  "collection_agent_grants",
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
        collectionPublications.organizationId,
        collectionPublications.appId,
        collectionPublications.version,
      ],
    }),
  ],
)
export const collectionAgentRevocations = sqliteTable("collection_agent_revocations", {
  grantId: text("grant_id")
    .primaryKey()
    .references(() => collectionAgentGrants.id),
  actorId: text("actor_id")
    .notNull()
    .references(() => systemAccounts.id),
  reason: text("reason").notNull(),
  revokedAt: integer("revoked_at").notNull(),
})

export const collectionAuditQueue = sqliteTable("collection_audit_queue", {
  sequence: integer("sequence").primaryKey({ autoIncrement: true }),
  eventId: text("event_id")
    .notNull()
    .unique()
    .references(() => systemAuditEvents.eventId),
  envelope: text("envelope").notNull(),
  queuedAt: integer("queued_at").notNull(),
})
export const collectionAuditReceipts = sqliteTable("collection_audit_receipts", {
  sequence: integer("sequence")
    .primaryKey()
    .references(() => collectionAuditQueue.sequence),
  digest: text("digest").notNull(),
  signature: text("signature").notNull(),
  receivedAt: integer("received_at").notNull(),
})

export const collectionHistoryExceptions = sqliteTable(
  "collection_history_exceptions",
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
    index("collection_history_exceptions_expiry").on(t.expiresAt, t.id),
    foreignKey({
      columns: [t.organizationId, t.appId, t.collectionId, t.recordId],
      foreignColumns: [
        collectionRecords.organizationId,
        collectionRecords.appId,
        collectionRecords.collectionId,
        collectionRecords.recordId,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.appId, t.recordSequence],
      foreignColumns: [
        collectionEvents.organizationId,
        collectionEvents.appId,
        collectionEvents.sequence,
      ],
    }),
  ],
)
export const collectionExceptionActions = sqliteTable(
  "collection_exception_actions",
  {
    exceptionId: text("exception_id")
      .notNull()
      .references(() => collectionHistoryExceptions.id),
    action: text("action").notNull(),
    actor: text("actor")
      .notNull()
      .references(() => systemAccounts.id),
    reason: text("reason").notNull(),
    occurredAt: integer("occurred_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.exceptionId, t.action] })],
)
export const collectionAuditVerification = sqliteTable("collection_audit_verification", {
  id: integer("id").primaryKey(),
  cursor: integer("cursor").notNull(),
  highWater: integer("high_water").notNull(),
  failed: integer("failed").notNull(),
  checkedAt: integer("checked_at").notNull(),
})
