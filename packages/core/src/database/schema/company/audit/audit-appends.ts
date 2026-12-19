import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core"
import { sql } from "drizzle-orm"

export const companyAuditAppendGuard = sqliteTable("company_audit_append_guard", {
  auditId: text("audit_id").primaryKey().notNull(),
  eventId: text("event_id").notNull().unique(),
})

export const companyAuditEventAppends = sqliteTable("company_audit_event_appends", {
  stagingId: text("staging_id")
    .primaryKey()
    .notNull()
    .default(
      sql`(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))`,
    ),
  eventId: text("event_id").notNull(),
  requestId: text("request_id").notNull(),
  actorAccountId: text("actor_account_id"),
  actorEmployeeId: text("actor_employee_id"),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  outcome: text("outcome").notNull(),
  reasonCode: text("reason_code"),
  authorizationJson: text("authorization_json"),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  metadataJson: text("metadata_json"),
  clientIp: text("client_ip"),
  clientName: text("client_name").notNull(),
  createdAt: integer("created_at").notNull(),
})
