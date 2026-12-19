import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import type { InferSelectModel } from "drizzle-orm"
import { sql } from "drizzle-orm"
import { check, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core"

/** 雇用期間の版。最新 revision の非 void 行を現在有効な期間として読む。 */
export const employmentPeriodVersions = sqliteTable(
  "company_employment_period_versions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    periodId: text("period_id").notNull(),
    revision: integer("revision").notNull(),
    employeeId: text("employee_id").notNull().$type<EmployeeId>(),
    startsOn: text("starts_on").notNull(),
    endsOn: text("ends_on"),
    isVoid: integer("is_void", { mode: "boolean" }).notNull().default(false),
    recordedByActionId: text("recorded_by_action_id").notNull(),
    recordedAt: integer("recorded_at").notNull(),
  },
  (table) => [
    unique().on(table.periodId, table.revision),
    check("company_employment_period_versions_revision", sql`${table.revision} > 0`),
    check(
      "company_employment_period_versions_range",
      sql`${table.endsOn} IS NULL OR ${table.startsOn} < ${table.endsOn}`,
    ),
  ],
)

export type EmploymentPeriodVersionRow = InferSelectModel<typeof employmentPeriodVersions>
