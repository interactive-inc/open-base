import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import { EmployeeSearchKeyValue } from "@open-base/core/company/workforce/domain/values/employee-search-key.value"

type EmployeeDirectoryRow = Readonly<{
  id: string
  name: string
  code: string | null
  email: string | null
  phone: string | null
  account_id: AccountIdValue["value"] | null
  status: "active" | "leave" | "retired" | "inactive"
  employment_id: string | null
  unit_id: string | null
  unit_code: string | null
  unit_name: string | null
  position: string | null
}>

type CompanyEmployeeDirectoryPage = Readonly<{
  employees: ReadonlyArray<
    CompanyEmployeeDirectoryEntry & { accountId: EmployeeDirectoryRow["account_id"] }
  >
  total: number
}>
type CompanyAccountEmployeeDirectoryEntry = Readonly<{
  accountId: AccountIdValue["value"]
  employee: CompanyEmployeeDirectoryEntry
}>

/** 指定された暦日または会社営業日の名簿。一覧と単体参照が同じ規則で読む。 */
export class CompanyEmployeeDirectory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findById(
    employeeId: EmployeeId,
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryEntry | null | Error> {
    const employees = await this.findForEmployeeIds([employeeId], asOf)

    return employees instanceof Error ? employees : (employees[0] ?? null)
  }

  async findByCode(
    employeeCode: string,
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryEntry | null | Error> {
    // 番号は変えられる。一度でもその番号を持った従業員を台帳から選び、その日の番号で確かめる。
    const rows = await this.findRows(
      sql`SELECT resource_id AS id FROM company_resource_revisions
        WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'employee'
          AND json_extract(attributes_json, '$.employeeCode') = ${employeeCode}`,
      asOf,
    )

    if (rows instanceof Error) {
      return rows
    }

    const row = rows.find((employee) => employee.code === employeeCode)

    return row === undefined ? null : this.toEntry(row)
  }

  async findForEmployeeIds(
    employeeIds: ReadonlyArray<EmployeeId>,
    asOf?: CalendarDate,
  ): Promise<ReadonlyArray<CompanyEmployeeDirectoryEntry> | Error> {
    const rows = await this.findRows(
      sql`SELECT value AS id FROM json_each(${JSON.stringify(employeeIds)})`,
      asOf,
    )

    return rows instanceof Error ? rows : rows.map((row) => this.toEntry(row))
  }

  async findForAccountIds(
    accountIds: ReadonlyArray<AccountIdValue["value"]>,
    asOf?: CalendarDate,
  ): Promise<ReadonlyArray<CompanyAccountEmployeeDirectoryEntry> | Error> {
    // 結び付きは移せる。一度でもそのアカウントを持った従業員を台帳から選び、その日のアカウントで確かめる。
    const rows = await this.findRows(
      sql`SELECT json_extract(attributes_json, '$.employeeId') AS id FROM company_resource_revisions
        WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'account-employee-link'
          AND json_extract(attributes_json, '$.accountId')
            IN (SELECT value FROM json_each(${JSON.stringify(accountIds)}))`,
      asOf,
    )

    if (rows instanceof Error) {
      return rows
    }

    return rows.flatMap((row) =>
      row.account_id !== null && accountIds.includes(row.account_id)
        ? [{ accountId: row.account_id, employee: this.toEntry(row) }]
        : [],
    )
  }

  async list(
    input: {
      query: string | null
      organizationUnit: string | null
      status: "active" | "leave" | "retired" | null
      limit: number
      offset: number
    },
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryPage | Error> {
    if (
      !Number.isSafeInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 100 ||
      !Number.isSafeInteger(input.offset) ||
      input.offset < 0
    ) {
      return new Error("invalid Company employee directory page")
    }

    const source = this.source(sql`(${input.status} IS NULL OR employee.status = ${input.status})
      AND (${input.organizationUnit} IS NULL OR ${input.organizationUnit} IN (unit.code, unit.name))`)

    const ordered = sql`${this.columns()} ${source} ORDER BY employee.code, employee.id`
    const day = new ReadCompanyDay(this.c)

    if (input.query === null) {
      const page = await Promise.all([
        day.execute<EmployeeDirectoryRow>({
          selection: sql`${ordered} LIMIT ${input.limit} OFFSET ${input.offset}`,
          asOf,
        }),
        day.execute<{ total: number }>({
          selection: sql`SELECT count(*) AS total ${source}`,
          asOf,
        }),
      ])

      const rows = page[0]
      const count = page[1]

      if (rows instanceof Error) {
        return rows
      }

      if (count instanceof Error) {
        return count
      }

      return {
        employees: rows.map((row) => ({ ...this.toEntry(row), accountId: row.account_id })),
        total: count[0]?.total ?? 0,
      }
    }

    const rows = await day.execute<EmployeeDirectoryRow>({ selection: ordered, asOf })

    if (rows instanceof Error) {
      return rows
    }

    // SQLite は NFKC を持たないため、氏名と番号を共通の規則で照合してから件数とページを決める。
    const nameSearch = new EmployeeSearchKeyValue({ text: input.query })
    const codeSearch = input.query.toLowerCase()

    const matched = rows.filter(
      (row) =>
        new EmployeeSearchKeyValue({ text: row.name }).includes(nameSearch) ||
        row.code?.toLowerCase().includes(codeSearch) === true,
    )

    return {
      employees: matched
        .slice(input.offset, input.offset + input.limit)
        .map((row) => ({ ...this.toEntry(row), accountId: row.account_id })),
      total: matched.length,
    }
  }

  /** `employees` は、従業員の識別子を `id` の一列で返す副問い合わせ。 */
  private findRows(employees: SQL, asOf?: CalendarDate) {
    return new ReadCompanyDay(this.c).execute<EmployeeDirectoryRow>({
      employees,
      selection: sql`${this.columns()} ${this.source(sql`true`)} ORDER BY employee.id`,
      asOf,
    })
  }

  private columns(): SQL {
    return sql`SELECT employee.id, employee.name, employee.code, employee.email, employee.phone,
      employee.account_id, employee.status, employee.employment_id,
      unit.id AS unit_id, unit.code AS unit_code, unit.name AS unit_name, assignment.position`
  }

  private source(condition: SQL): SQL {
    return sql`FROM day_employees AS employee
      LEFT JOIN day_assignments AS assignment
        ON assignment.employee_id = employee.id AND assignment.type = 'primary'
      LEFT JOIN day_units AS unit ON unit.id = assignment.unit_id
      WHERE ${condition}`
  }

  private toEntry(row: EmployeeDirectoryRow): CompanyEmployeeDirectoryEntry {
    return Object.freeze({
      id: WorkforceIdValue.restore("employee", row.id),
      officialName: row.name,
      employeeCode: row.code,
      email: row.email,
      phone: row.phone,
      employment:
        row.employment_id === null || row.status === "inactive"
          ? null
          : Object.freeze({
              id: WorkforceIdValue.restore("employment", row.employment_id),
              status: ({ active: "ACTIVE", leave: "ON_LEAVE", retired: "TERMINATED" } as const)[
                row.status
              ],
            }),
      primaryAssignment:
        row.unit_id === null || row.unit_code === null || row.unit_name === null
          ? null
          : Object.freeze({
              organizationUnitId: row.unit_id,
              organizationUnitCode: row.unit_code,
              organizationUnitName: row.unit_name,
              positionTitle: row.position,
            }),
    })
  }
}
