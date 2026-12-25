import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { PersonnelActionKind } from "@open-base/core/company/employment/domain/values/personnel-action-kind.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"
import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

/** 人事アクション台帳。事実は追記のみで、訂正も corrected アクションとして記録する。 */
export const personnelActions = sqliteTable(
  "company_personnel_actions",
  {
    id: text("id").primaryKey().$type<PersonnelActionId>(),
    /** 主キーを UUID へ移す前の値。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    employeeId: text("employee_id").notNull().$type<EmployeeId>(),
    kind: text("kind").notNull().$type<PersonnelActionKind>(),
    eventOn: text("event_on").notNull(),
    recordedAt: integer("recorded_at").notNull(),
    recordedByAccountId: text("recorded_by_account_id").$type<AccountIdValue["value"]>(),
    requestedByEmployeeId: text("requested_by_employee_id").$type<EmployeeId>(),
    sourceType: text("source_type").notNull().$type<"application" | "direct" | "system">(),
    sourceApplicationId: integer("source_application_id"),
    correctsActionId: text("corrects_action_id"),
    operationId: text("operation_id").notNull().unique(),
    payloadFingerprint: text("payload_fingerprint").notNull(),
    /** 発令した人が指定した内容。この列を足す前の発令と、入力の無い発令は null。 */
    input: text("input"),
    summaryJson: text("summary_json").notNull(),
  },
  (table) => [
    uniqueIndex("uq_company_personnel_actions_source_application")
      .on(table.sourceApplicationId)
      .where(sql`source_application_id IS NOT NULL`),
    uniqueIndex("uq_company_personnel_actions_correction")
      .on(table.correctsActionId)
      .where(sql`corrects_action_id IS NOT NULL`),
    check(
      "company_personnel_actions_kind",
      sql`${table.kind} IN (
        'hire', 'rehire', 'primary_assignment_started', 'transferred',
        'concurrent_assignment_started', 'assignment_ended', 'position_changed',
        'manager_changed', 'department_responsibility_started',
        'department_responsibility_ended', 'leave_started', 'returned', 'retired',
        'corrected', 'initial_state', 'employment_revised'
      )`,
    ),
    check(
      "company_personnel_actions_event_on",
      sql`length(${table.eventOn}) = 10
          AND substr(${table.eventOn}, 5, 1) = '-'
          AND substr(${table.eventOn}, 8, 1) = '-'`,
    ),
    check(
      "company_personnel_actions_source",
      sql`(${table.sourceType} = 'application' AND ${table.sourceApplicationId} IS NOT NULL)
          OR (${table.sourceType} != 'application' AND ${table.sourceApplicationId} IS NULL)`,
    ),
    check(
      "company_personnel_actions_correction_target",
      sql`${table.correctsActionId} IS NULL OR ${table.correctsActionId} != ${table.id}`,
    ),
    check(
      "company_personnel_actions_input",
      sql`${table.input} IS NULL OR json_valid(${table.input})`,
    ),
  ],
)

export const employeeLifecycleRevisions = sqliteTable("company_employee_lifecycle_revisions", {
  employeeId: text("employee_id").primaryKey().$type<EmployeeId>(),
  revision: integer("revision").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
})
