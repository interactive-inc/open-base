import type { PersonnelActionKind } from "@open-base/core/company/employment/lib/personnel-action-kind"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { InferSelectModel } from "drizzle-orm"
import { sql } from "drizzle-orm"
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

export const personnelActionRequests = sqliteTable(
  "company_personnel_action_requests",
  {
    id: text("id").primaryKey(),
    applicationId: integer("application_id").notNull().unique(),
    systemProposalSeriesId: text("system_proposal_series_id").unique(),
    targetEmployeeId: text("target_employee_id").$type<EmployeeId>(),
    subjectSnapshotJson: text("subject_snapshot_json"),
    targetDepartmentCode: text("target_department_code"),
    kind: text("kind")
      .notNull()
      .$type<Exclude<PersonnelActionKind, "initial_state" | "employment_revised">>(),
    payloadJson: text("payload_json").notNull(),
    payloadFingerprint: text("payload_fingerprint"),
    requestedByEmployeeId: text("requested_by_employee_id").notNull().$type<EmployeeId>(),
    baseEmployeeRevision: integer("base_employee_revision"),
    baseOrganizationRevision: integer("base_organization_revision"),
    baseCompanyRevision: integer("base_company_revision"),
    createdAt: integer("created_at").notNull(),
    appliedActionId: text("applied_action_id"),
    withdrawnAt: integer("withdrawn_at"),
    withdrawnByEmployeeId: text("withdrawn_by_employee_id").$type<EmployeeId>(),
  },
  (table) => [
    uniqueIndex("uq_company_personnel_action_requests_applied_action")
      .on(table.appliedActionId)
      .where(sql`applied_action_id IS NOT NULL`),
  ],
)

export type PersonnelActionRequestRow = InferSelectModel<typeof personnelActionRequests>

export const lifecycleOutbox = sqliteTable(
  "company_lifecycle_outbox_entries",
  {
    /** 人事の発令と同じ batch で足す行の主キー。列の既定値で UUID を採番する。 */
    id: text("id").primaryKey(),
    /** 主キーを UUID へ移す前の整数の主キー。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    personnelActionId: text("personnel_action_id").notNull(),
    effectType: text("effect_type").notNull().$type<"hire" | "retired">(),
    payloadJson: text("payload_json").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    processedAt: integer("processed_at"),
    lastErrorCode: text("last_error_code"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_lifecycle_outbox_action_effect").on(table.personnelActionId, table.effectType),
  ],
)

export type LifecycleOutboxRow = InferSelectModel<typeof lifecycleOutbox>
