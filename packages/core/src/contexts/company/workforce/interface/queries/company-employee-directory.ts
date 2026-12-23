import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { companyWorkforceResourceBindings } from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { employees } from "@open-base/core/database/schema/company/workforce/employee"
import { CompanyEmploymentStateSql } from "@open-base/core/company/employment/interface/queries/company-employment-state-sql"
import { EmployeeSearchKeyValue } from "@open-base/core/company/workforce/domain/values/employee-search-key.value"
import { z } from "zod"

const employeeDirectoryRow = z.object({
  id: z.string(),
  official_name: z.string(),
  employee_code: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  employment_id: z.string().nullable(),
  employment_status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]).nullable(),
  employment_valid: z.number().nullable(),
  organization_unit_id: z.string().nullable(),
  organization_unit_code: z.string().nullable(),
  organization_unit_name: z.string().nullable(),
  position_title: z.string().nullable(),
  assignment_employment_id: z.string().nullable(),
  assignment_count: z.number().nullable(),
  unit_count: z.number().nullable(),
})
type EmployeeDirectoryRow = z.infer<typeof employeeDirectoryRow>

type CompanyEmployeeDirectoryPage = Readonly<{
  employees: ReadonlyArray<CompanyEmployeeDirectoryEntry>
  total: number
}>
type CompanyAccountEmployeeDirectoryEntry = Readonly<{
  accountId: AccountIdValue["value"]
  employee: CompanyEmployeeDirectoryEntry
}>

/** 指定された暦日または会社営業日の期間履歴で、一覧と単体参照を揃える。 */
export class CompanyEmployeeDirectory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 一覧と単体参照で共通に使う、会社営業日の在籍、主務、組織の時点。 */
  static currentPeriodsSql(props: Readonly<{ businessDate: string }>): SQL {
    return sql`${new CompanyEmploymentStateSql().execute({ businessDate: props.businessDate })},
  current_employment AS (
    SELECT employee_id, min(employment_id) AS id,
           CASE min(status) WHEN 'active' THEN 'ACTIVE' WHEN 'leave' THEN 'ON_LEAVE' END AS status,
           (count(*) = 1 AND count(status_period_id) = 1
            AND min(status_starts_on >= employment_starts_on
              AND (employment_ends_on IS NULL
                OR (status_ends_on IS NOT NULL AND status_ends_on <= employment_ends_on)))) AS is_valid
    FROM current_employment_states
    GROUP BY employee_id
    UNION ALL
    SELECT period.employee_id, period.period_id AS id, 'TERMINATED' AS status, 1 AS is_valid
    FROM latest_employment_periods AS period
    WHERE period.is_void = 0 AND period.ends_on <= ${props.businessDate}
      AND NOT EXISTS (
        SELECT 1 FROM current_employment_states AS current
        WHERE current.employee_id = period.employee_id
      )
      AND NOT EXISTS (
        SELECT 1 FROM latest_employment_periods AS newer
        WHERE newer.employee_id = period.employee_id AND newer.is_void = 0 AND newer.ends_on <= ${props.businessDate}
          AND (newer.ends_on > period.ends_on OR (newer.ends_on = period.ends_on
            AND (newer.starts_on > period.starts_on
              OR (newer.starts_on = period.starts_on AND newer.period_id > period.period_id))))
      )
  ),
  current_assignment AS (
    SELECT assignment.employee_id,
           min(assignment.organization_unit_id) AS organization_unit_id,
           min(assignment.position_title) AS position_title,
           min(assignment.employment_id) AS employment_id,
           count(*) AS matching_count
    FROM company_organization_assignment_period_versions AS assignment
    WHERE assignment.assignment_type = 'PRIMARY'
      AND assignment.is_void = 0
      AND assignment.starts_on <= ${props.businessDate}
      AND (assignment.ends_on IS NULL OR ${props.businessDate} < assignment.ends_on)
      AND NOT EXISTS (
        SELECT 1 FROM company_organization_assignment_period_versions AS newer
        WHERE newer.period_id = assignment.period_id AND newer.revision > assignment.revision
      )
    GROUP BY assignment.employee_id
  ),
  current_unit AS (
    SELECT unit.organization_unit_id, min(unit.code) AS code, min(unit.official_name) AS official_name,
           count(*) AS matching_count
    FROM company_organization_unit_period_versions AS unit
    WHERE unit.is_void = 0
      AND unit.starts_on <= ${props.businessDate}
      AND (unit.ends_on IS NULL OR ${props.businessDate} < unit.ends_on)
      AND NOT EXISTS (
        SELECT 1 FROM company_organization_unit_period_versions AS newer
        WHERE newer.period_id = unit.period_id AND newer.revision > unit.revision
      )
    GROUP BY unit.organization_unit_id
  )`
  }

  findById(
    employeeId: EmployeeId,
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryEntry | null | Error> {
    return this.find(sql`employee.id = ${employeeId}`, asOf)
  }

  findByCode(
    employeeCode: string,
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryEntry | null | Error> {
    return this.find(sql`employee.employee_code = ${employeeCode}`, asOf)
  }

  async findForEmployeeIds(
    employeeIds: ReadonlyArray<EmployeeId>,
    asOf?: CalendarDate,
  ): Promise<ReadonlyArray<CompanyEmployeeDirectoryEntry> | Error> {
    const unique = [...new Set(employeeIds)]

    if (unique.length === 0) {
      return []
    }

    const businessDate = this.businessDate(asOf)

    if (businessDate instanceof Error) {
      return businessDate
    }

    try {
      const statements: D1PreparedStatement[] = []

      // 営業日は断片の中で何度も束縛されるので、D1 の束縛数の上限に掛からないよう ID は JSON で渡す。
      for (let offset = 0; offset < unique.length; offset += 99) {
        const chunk = unique.slice(offset, offset + 99)

        statements.push(
          toD1Statement(
            this.c.env.DB,
            sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate })} ${this.selectSql()} ${this.fromSql()}
             WHERE employee.id IN (SELECT value FROM json_each(${JSON.stringify(chunk)})) ORDER BY employee.id`,
          ),
        )
      }

      const batch2 = await this.c.env.DB.batch([this.bindingStatement(), ...statements])

      const binding = batch2[0]
      const snapshots = batch2.slice(1)
      const bindingError = this.checkBindings(binding)

      if (bindingError !== null) {
        return bindingError
      }

      if (
        snapshots.length !== statements.length ||
        snapshots.some((snapshot) => !snapshot.success)
      ) {
        return new Error("failed to read Company employee snapshot")
      }

      const entries: CompanyEmployeeDirectoryEntry[] = []
      const seen = new Set<EmployeeId>()

      for (const snapshot of snapshots) {
        for (const row of snapshot.results) {
          const employee = this.restore(row)

          if (employee instanceof Error) {
            return employee
          }

          if (seen.has(employee.id)) {
            return new Error("Company employee identity is ambiguous")
          }

          seen.add(employee.id)
          entries.push(employee)
        }
      }

      return entries
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read Company employees")
    }
  }

  async findForAccountIds(
    accountIds: ReadonlyArray<AccountIdValue["value"]>,
    asOf?: CalendarDate,
  ): Promise<ReadonlyArray<CompanyAccountEmployeeDirectoryEntry> | Error> {
    const unique = [...new Set(accountIds)]

    if (unique.length === 0) {
      return []
    }

    const businessDate = this.businessDate(asOf)

    if (businessDate instanceof Error) {
      return businessDate
    }

    const statements: D1PreparedStatement[] = []

    // 営業日は断片の中で何度も束縛されるので、D1 の束縛数の上限に掛からないよう ID は JSON で渡す。
    for (let offset = 0; offset < unique.length; offset += 99) {
      const chunk = unique.slice(offset, offset + 99)

      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate })} ${this.selectSql()}, link.account_id
         ${this.fromSql()}
         JOIN company_account_employee_resource_bindings AS link ON link.employee_id = employee.id
         JOIN company_resource_revisions AS link_revision
           ON link_revision.organization_id = link.organization_id
           AND link_revision.resource_type = 'account-employee-link'
           AND link_revision.resource_id = link.resource_id
           AND link_revision.revision = (
             SELECT current_link.revision FROM company_resource_revisions AS current_link
             WHERE current_link.organization_id = link.organization_id
               AND current_link.resource_type = 'account-employee-link'
               AND current_link.resource_id = link.resource_id
               AND current_link.effective_from <= ${businessDate}
             ORDER BY current_link.effective_from DESC, current_link.revision DESC LIMIT 1)
           AND link_revision.state = 'active'
           AND (link_revision.effective_to IS NULL OR ${businessDate} < link_revision.effective_to)
           AND json_extract(link_revision.attributes_json, '$.accountId') = link.account_id
           AND json_extract(link_revision.attributes_json, '$.employeeId') = link.employee_id
         WHERE link.account_id IN (SELECT value FROM json_each(${JSON.stringify(chunk)})) ORDER BY link.account_id`,
        ),
      )
    }

    try {
      const batch2 = await this.c.env.DB.batch([this.bindingStatement(), ...statements])

      const binding = batch2[0]
      const snapshots = batch2.slice(1)
      const bindingError = this.checkBindings(binding)

      if (bindingError !== null) {
        return bindingError
      }

      if (
        snapshots.length !== statements.length ||
        snapshots.some((snapshot) => !snapshot.success)
      ) {
        return new Error("failed to read Company Account employee snapshot")
      }

      const entries: CompanyAccountEmployeeDirectoryEntry[] = []
      const seen = new Set<AccountIdValue["value"]>()

      for (const snapshot of snapshots) {
        for (const row of snapshot.results) {
          const link = z
            .object({
              account_id: z.custom<AccountIdValue["value"]>((value) =>
                AccountIdValue.isValid(value),
              ),
            })
            .safeParse(row)

          if (!link.success) {
            return link.error
          }

          if (seen.has(link.data.account_id)) {
            return new Error("Company Account employee is ambiguous")
          }

          const employee = this.restore(row)

          if (employee instanceof Error) {
            return employee
          }

          seen.add(link.data.account_id)
          entries.push({ accountId: link.data.account_id, employee })
        }
      }

      return entries
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read Company Account employees")
    }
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
      input.offset < 0 ||
      input.offset > 10_000
    ) {
      return new Error("invalid Company employee directory page")
    }

    const businessDate = this.businessDate(asOf)

    if (businessDate instanceof Error) {
      return businessDate
    }

    const conditions: SQL[] = []

    if (input.organizationUnit !== null) {
      conditions.push(
        sql`(unit.code = ${input.organizationUnit} OR unit.official_name = ${input.organizationUnit})`,
      )
    }

    if (input.status !== null) {
      const status =
        input.status === "active" ? "ACTIVE" : input.status === "leave" ? "ON_LEAVE" : "TERMINATED"

      conditions.push(sql`(employment.status = ${status} OR employment.is_valid = 0)`)
    }

    const where = conditions.length === 0 ? sql`` : sql`WHERE ${sql.join(conditions, sql` AND `)}`
    const source = sql`${this.fromSql()} ${where}`

    try {
      const batch2 = await this.c.env.DB.batch([
        this.bindingStatement(),
        toD1Statement(
          this.c.env.DB,
          sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate })} ${this.selectSql()} ${source}
           ORDER BY employee.employee_code, employee.id${input.query === null ? sql` LIMIT ${input.limit} OFFSET ${input.offset}` : sql``}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate })} SELECT count(*) AS total ${source}`,
        ),
      ])

      const binding = batch2[0]
      const snapshot = batch2.slice(1)
      const bindingError = this.checkBindings(binding)

      if (bindingError !== null) {
        return bindingError
      }

      const rows = snapshot[0]
      const count = snapshot[1]

      if (snapshot.length !== 2 || !rows?.success || !count?.success) {
        return new Error("failed to read Company employee directory snapshot")
      }

      const total = z.object({ total: z.number().int().nonnegative() }).safeParse(count.results[0])

      if (!total.success) {
        return total.error
      }

      if (input.query === null) {
        const employees: CompanyEmployeeDirectoryEntry[] = []

        for (const row of rows.results) {
          const employee = this.restore(row)

          if (employee instanceof Error) {
            return employee
          }

          employees.push(employee)
        }

        return { employees, total: total.data.total }
      }

      // SQLite は NFKC を持たないため、氏名と番号を共通の規則で照合してから件数とページを決める。
      // 照合に当たった行だけを検査し、検索の対象外の行の不整合で検索全体を止めない。
      const nameSearch = new EmployeeSearchKeyValue({ text: input.query })
      const codeSearch = input.query.toLowerCase()

      const matched = rows.results.filter((row) => {
        const names = z
          .object({ official_name: z.unknown(), employee_code: z.unknown() })
          .safeParse(row)

        if (!names.success) {
          return false
        }

        const name = names.data.official_name
        const code = names.data.employee_code

        // 読み取れない氏名は一致扱いにしない。番号で当たった行は、ページに入れば後で検査する。
        return (
          (typeof name === "string" &&
            new EmployeeSearchKeyValue({ text: name }).includes(nameSearch)) ||
          (typeof code === "string" && code.toLowerCase().includes(codeSearch))
        )
      })

      const page: CompanyEmployeeDirectoryEntry[] = []

      for (const row of matched.slice(input.offset, input.offset + input.limit)) {
        const employee = this.restore(row)

        if (employee instanceof Error) {
          return employee
        }

        page.push(employee)
      }

      return { employees: page, total: matched.length }
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to list Company employee directory")
    }
  }

  private async find(
    predicate: SQL,
    asOf?: CalendarDate,
  ): Promise<CompanyEmployeeDirectoryEntry | null | Error> {
    const businessDate = this.businessDate(asOf)

    if (businessDate instanceof Error) {
      return businessDate
    }

    try {
      const batch2 = await this.c.env.DB.batch([
        this.bindingStatement(),
        toD1Statement(
          this.c.env.DB,
          sql`${CompanyEmployeeDirectory.currentPeriodsSql({ businessDate })} ${this.selectSql()} ${this.fromSql()}
           WHERE ${predicate} LIMIT 2`,
        ),
      ])

      const binding = batch2[0]
      const rows = batch2[1]
      const bindingError = this.checkBindings(binding)

      if (bindingError !== null) {
        return bindingError
      }

      if (rows === undefined || !rows.success) {
        return new Error("failed to read Company employee directory")
      }

      if (rows.results.length === 0) {
        return null
      }

      if (rows.results.length !== 1) {
        return new Error("Company employee identity is ambiguous")
      }

      return this.restore(rows.results[0])
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read Company employee directory")
    }
  }

  /**
   * 公開束縛が欠けた従業員の有無を読む1文。同じbatchの先頭に置き、別の往復を増やさずに同じ時点の状態で検査する。
   * 結果は checkBindings で判定する。
   */
  private bindingStatement(): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT 1 AS missing FROM ${employees} AS employee
    WHERE NOT EXISTS (
      SELECT 1 FROM ${companyWorkforceResourceBindings} AS binding
      WHERE binding.resource_type = 'employee' AND binding.employee_id = employee.id
    )
    LIMIT 1`,
    )
  }

  /** bindingStatement の結果を判定する。読めない結果も不完全として扱う。 */
  private checkBindings(result: D1Result | undefined): Error | null {
    if (result === undefined || !result.success) {
      return new Error("failed to verify Company employee public bindings")
    }

    if (result.results.length !== 0) {
      return new Error("Company employee public binding is incomplete")
    }

    return null
  }

  private businessDate(asOf?: CalendarDate) {
    if (asOf !== undefined) {
      return asOf
    }

    return new ResolveCompanyBusinessDateService().resolve({
      now: this.c.var.now().toISOString(),
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })
  }

  private selectSql(): SQL {
    return sql`SELECT employee.id, employee.official_name, employee.employee_code,
      employee.email, employee.phone,
      employment.id AS employment_id, employment.status AS employment_status,
      employment.is_valid AS employment_valid,
      assignment.organization_unit_id, assignment.position_title,
      assignment.employment_id AS assignment_employment_id,
      assignment.matching_count AS assignment_count,
      unit.code AS organization_unit_code, unit.official_name AS organization_unit_name,
      unit.matching_count AS unit_count`
  }

  private fromSql(): SQL {
    return sql`FROM current_employees AS employee
      LEFT JOIN current_employment AS employment ON employment.employee_id = employee.id
      LEFT JOIN current_assignment AS assignment ON assignment.employee_id = employee.id
      LEFT JOIN current_unit AS unit ON unit.organization_unit_id = assignment.organization_unit_id`
  }

  private restore(value: unknown): CompanyEmployeeDirectoryEntry | Error {
    const parsed = employeeDirectoryRow.safeParse(value)

    if (!parsed.success) {
      return parsed.error
    }

    const row = parsed.data

    if (!this.isConsistent(row)) {
      return new Error(
        "Company employee directory contains an incomplete or ambiguous period snapshot",
      )
    }

    return Object.freeze({
      id: WorkforceIdValue.restoreOpaque("employee", row.id),
      officialName: row.official_name,
      employeeCode: row.employee_code,
      email: row.email,
      phone: row.phone,
      employment:
        row.employment_id === null || row.employment_status === null
          ? null
          : Object.freeze({
              id: WorkforceIdValue.restoreOpaque("employment", row.employment_id),
              status: row.employment_status,
            }),
      primaryAssignment:
        row.organization_unit_id === null ||
        row.organization_unit_code === null ||
        row.organization_unit_name === null
          ? null
          : Object.freeze({
              organizationUnitId: row.organization_unit_id,
              organizationUnitCode: row.organization_unit_code,
              organizationUnitName: row.organization_unit_name,
              positionTitle: row.position_title,
            }),
    })
  }

  private isConsistent(row: EmployeeDirectoryRow): boolean {
    if ((row.employment_id === null) !== (row.employment_status === null)) {
      return false
    }

    if (row.employment_id !== null && row.employment_valid !== 1) {
      return false
    }

    if ((row.organization_unit_id === null) !== (row.organization_unit_code === null)) {
      return false
    }

    if ((row.organization_unit_id === null) !== (row.organization_unit_name === null)) {
      return false
    }

    if (row.assignment_count === null) {
      return row.organization_unit_id === null
    }

    if (row.assignment_count !== 1 || row.unit_count !== 1) {
      return false
    }

    return (
      row.assignment_employment_id === row.employment_id &&
      (row.employment_status === "ACTIVE" || row.employment_status === "ON_LEAVE")
    )
  }
}
