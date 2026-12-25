import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { sql } from "drizzle-orm"
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

/**
 * 会社で働く人。ほかの業務が参照する識別子を持ち、値は台帳から作り直す今日の写し。写した日は会社の行の `projectedOn`。
 * その日の名簿に居ない人（入社の前に登録した人、取り消した人）の行も残し、`removedAt` を付ける。
 */
export const employees = sqliteTable(
  "company_employees",
  {
    id: text("id").primaryKey().$type<EmployeeId>(),
    /** 主キーを UUID へ移す前の値。移行前の記録を現在の行へ辿るために残す。 */
    legacyId: text("legacy_id").unique(),
    name: text("name").notNull(),
    code: text("code"),
    email: text("email"),
    phone: text("phone"),
    accountId: text("account_id"),
    /** 退職は retired、入社の前と雇用の無い人は inactive。 */
    status: text("status", { enum: ["active", "leave", "retired", "inactive"] })
      .notNull()
      .default("inactive"),
    /** 在籍か休職の雇用。退職した人は最後の雇用。 */
    employmentId: text("employment_id"),
    removedAt: text("removed_at"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("company_employees_code_unique").on(table.code),
    uniqueIndex("company_employees_account_id_unique").on(table.accountId),
    index("company_employees_status").on(table.status, table.code),
    check("company_employees_id_length", sql`length(${table.id}) BETWEEN 1 AND 128`),
    check(
      "company_employees_name",
      sql`length(${table.name}) BETWEEN 1 AND 200 AND trim(${table.name}) = ${table.name}`,
    ),
    check(
      "company_employees_code",
      sql`${table.code} IS NULL OR (length(${table.code}) BETWEEN 1 AND 64 AND trim(${table.code}) = ${table.code})`,
    ),
    check(
      "company_employees_email",
      sql`${table.email} IS NULL OR (length(${table.email}) BETWEEN 1 AND 320 AND trim(${table.email}) = ${table.email})`,
    ),
    check(
      "company_employees_phone",
      sql`${table.phone} IS NULL OR (length(${table.phone}) BETWEEN 1 AND 64 AND trim(${table.phone}) = ${table.phone})`,
    ),
    check(
      "company_employees_status_valid",
      sql`${table.status} IN ('active', 'leave', 'retired', 'inactive')`,
    ),
    check(
      "company_employees_removed",
      sql`${table.removedAt} IS NULL OR (${table.status} = 'inactive' AND ${table.code} IS NULL AND ${table.accountId} IS NULL)`,
    ),
    check("company_employees_chronology", sql`${table.updatedAt} >= ${table.createdAt}`),
  ],
)

/** 今日ある部署。従業員の表と同じく、台帳から作り直す写し。 */
export const companyUnits = sqliteTable(
  "company_units",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"] }).notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => companyUnits.id),
  },
  (table) => [
    uniqueIndex("company_units_code_unique").on(table.code),
    check("company_units_id_length", sql`length(${table.id}) BETWEEN 1 AND 128`),
    check(
      "company_units_code",
      sql`length(${table.code}) BETWEEN 1 AND 64 AND trim(${table.code}) = ${table.code}`,
    ),
    check("company_units_name", sql`length(${table.name}) BETWEEN 1 AND 200`),
    check(
      "company_units_kind",
      sql`${table.kind} IN ('COMPANY', 'DIVISION', 'DEPARTMENT', 'TEAM', 'OTHER')`,
    ),
    check(
      "company_units_parent",
      sql`${table.parentId} IS NULL OR ${table.parentId} <> ${table.id}`,
    ),
  ],
)

/** 在籍と休職の人の、今日の所属。 */
export const companyAssignments = sqliteTable(
  "company_assignments",
  {
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    unitId: text("unit_id")
      .notNull()
      .references(() => companyUnits.id),
    type: text("type", { enum: ["primary", "concurrent"] }).notNull(),
    position: text("position"),
  },
  (table) => [
    primaryKey({ columns: [table.employeeId, table.unitId, table.type] }),
    uniqueIndex("company_assignments_one_primary")
      .on(table.employeeId)
      .where(sql`${table.type} = 'primary'`),
    index("company_assignments_unit").on(table.unitId),
    check("company_assignments_type", sql`${table.type} IN ('primary', 'concurrent')`),
    check(
      "company_assignments_position",
      sql`${table.position} IS NULL OR length(${table.position}) BETWEEN 1 AND 200`,
    ),
  ],
)

/** 在籍と休職の人の、部署ごとの今日の上長。 */
export const companyReportingLines = sqliteTable(
  "company_reporting_lines",
  {
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    unitId: text("unit_id")
      .notNull()
      .references(() => companyUnits.id),
    managerEmployeeId: text("manager_employee_id")
      .notNull()
      .references(() => employees.id),
  },
  (table) => [
    primaryKey({ columns: [table.employeeId, table.unitId, table.managerEmployeeId] }),
    index("company_reporting_lines_manager").on(table.managerEmployeeId),
    check("company_reporting_lines_self", sql`${table.employeeId} <> ${table.managerEmployeeId}`),
  ],
)

/** 従業員が会社の外の場所で使っている、今日のアカウント。 */
export const companyExternalAccounts = sqliteTable(
  "company_external_accounts",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    workspace: text("workspace"),
    handle: text("handle"),
    displayName: text("display_name"),
    url: text("url"),
  },
  (table) => [
    index("company_external_accounts_employee").on(table.employeeId, table.provider, table.subject),
    check("company_external_accounts_id_length", sql`length(${table.id}) BETWEEN 1 AND 255`),
    check("company_external_accounts_provider", sql`length(${table.provider}) BETWEEN 1 AND 64`),
    check("company_external_accounts_subject", sql`length(${table.subject}) BETWEEN 1 AND 255`),
  ],
)
