import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SQLiteColumn } from "drizzle-orm/sqlite-core"
import type { PersistedEmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import type { EmploymentType } from "@open-base/core/company/employment/lib/employment-type"
import type { DrizzleD1Database } from "drizzle-orm/d1"
import { CompanyEmploymentStateSql } from "@open-base/core/company/employment/interface/queries/company-employment-state-sql"
import { CompanyEmploymentStateTableSql } from "@open-base/core/company/employment/interface/queries/company-employment-state-table-sql"
import type { CompanyEmployeeDirectoryEntry } from "@open-base/core/company/workforce/domain/values/employee-directory-entry.value"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { companyEmployeeDirectorySql } from "@open-base/core/company/workforce/infrastructure/adapters/employee/lib/company-employee-directory-sql"
import { assertPublicEmployeeBindings } from "@open-base/core/company/workforce/infrastructure/adapters/employee/lib/public-employee-binding"
import { checkPublicEmployeeBindings } from "@open-base/core/company/workforce/infrastructure/adapters/employee/lib/check-public-employee-bindings"
import { publicEmployeeBindingStatement } from "@open-base/core/company/workforce/infrastructure/adapters/employee/lib/public-employee-binding-statement"
import { z } from "zod"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { toEmployeeSearchKey } from "@open-base/core/company/workforce/infrastructure/adapters/employee/lib/to-employee-search-key"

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
  accountId: AccountId
  employee: CompanyEmployeeDirectoryEntry
}>

type DateQuery =
  | Readonly<{ asOf: CalendarDate }>
  | Readonly<{ now: string; timeZone: string | undefined }>

/** 指定された暦日または会社営業日の期間履歴で、一覧と単体参照を揃える。 */
export class CompanyEmployeeDirectoryReadAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 会社営業日の氏名・在籍状態・雇用区分を1文につき1回だけ計算する派生表。呼び出し側は `source` を
   * `leftJoin(source, on(...))` で雇用行へ結合し、返された式を SELECT・WHERE・ORDER BY で使う。
   * 同じ文で複数の日付を使う場合は `alias` を変える。
   *
   * `employmentType` は未接続の雇用で SQL エラーにする（fail closed）。WHERE では結合順によって
   * 範囲外の行でも評価され得るため、絞り込みには未接続を通す `hasEmploymentType` / `isEmploymentType`
   * を使い、失敗は SELECT や集計の `employmentType` で表面化させる。
   */
  static employmentStateTable(
    c: DateQuery &
      Readonly<{
        alias: string
      }>,
  ) {
    const asOf =
      "asOf" in c
        ? c.asOf
        : new ResolveCompanyBusinessDateService().resolve({ now: c.now, timeZone: c.timeZone })

    if (asOf instanceof Error) {
      throw asOf
    }

    const alias = sql.identifier(c.alias)
    const column = (name: string) => sql`${alias}.${sql.identifier(name)}`
    const resolvedCount = column("resolved_count")
    const bindingCount = column("binding_count")
    const candidateType = column("employment_type")
    const body = new CompanyEmploymentStateTableSql().execute({ businessDate: asOf })

    const typeOrUnbound = (predicate: SQL) =>
      sql<boolean>`(${resolvedCount} = 1 AND (${bindingCount} = 0
        OR (${bindingCount} = 1 AND ${predicate})))`

    return Object.freeze({
      source: sql`(${body}) AS ${alias}`,
      on: (columns: Readonly<{ employmentId: SQLiteColumn; employeeId: SQLiteColumn }>) =>
        and(
          eq(column("employment_id"), columns.employmentId),
          eq(column("employee_id"), columns.employeeId),
        ) ?? sql`0`,
      officialName: sql<string | null>`${column("official_name")}`,
      status: sql<PersistedEmploymentStatus | null>`${column("status")}`,
      employmentType: sql<EmploymentType | null>`(CASE
        WHEN ${resolvedCount} IS NOT 1 THEN NULL
        WHEN ${bindingCount} = 0
          THEN json_extract('unbound_company_employment:' || ${column("employment_id")}, '$')
        WHEN ${bindingCount} != 1 THEN NULL
        ELSE ${candidateType} END)`,
      hasEmploymentType: typeOrUnbound(sql`${candidateType} IS NOT NULL`),
      isEmploymentType: (employmentType: EmploymentType) =>
        typeOrUnbound(sql`${candidateType} = ${employmentType}`),
    })
  }

  /** 従業員名だけが必要な製品の参照も、同じ人物履歴へ揃える。 */
  static async findNames(
    c: Readonly<{
      database: Pick<DrizzleD1Database, "select">
      now: string
      timeZone: string | undefined
      employeeIds: ReadonlyArray<EmployeeId>
    }>,
  ): Promise<ReadonlyMap<EmployeeId, string> | Error> {
    const employeeIds = c.employeeIds

    if (employeeIds.length === 0) {
      return new Map()
    }

    const asOf = new ResolveCompanyBusinessDateService().resolve({
      now: c.now,
      timeZone: c.timeZone,
    })

    if (asOf instanceof Error) {
      return asOf
    }

    const bindingError = await assertPublicEmployeeBindings(c.database)

    if (bindingError !== null) {
      return bindingError
    }

    try {
      const database = c.database
      const history = new CompanyEmploymentStateSql().execute({ businessDate: asOf })

      const rows = await database.select({
        id: sql<string>`id`,
        official_name: sql<string>`official_name`,
      }).from(sql`(${history}
        SELECT id, official_name FROM current_employees
        WHERE id IN (SELECT value FROM json_each(${JSON.stringify([...new Set(employeeIds)])}))
        ORDER BY id) employee_names`)

      const names = z
        .array(z.object({ id: z.string(), official_name: z.string().min(1) }))
        .parse(rows)

      const nameById = new Map<EmployeeId, string>()

      for (const row of names) {
        const employeeId = restoreOpaqueWorkforceId("employee", row.id)

        if (nameById.has(employeeId)) {
          return new Error("Company employee identity is ambiguous")
        }

        nameById.set(employeeId, row.official_name)
      }

      return nameById
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read Company employee names")
    }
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
            sql`${companyEmployeeDirectorySql(businessDate)} ${this.selectSql()} ${this.fromSql()}
             WHERE employee.id IN (SELECT value FROM json_each(${JSON.stringify(chunk)})) ORDER BY employee.id`,
          ),
        )
      }

      const batch2 = await this.c.env.DB.batch([
        publicEmployeeBindingStatement(this.c.env.DB),
        ...statements,
      ])

      const binding = batch2[0]
      const snapshots = batch2.slice(1)
      const bindingError = checkPublicEmployeeBindings(binding)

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
    accountIds: ReadonlyArray<AccountId>,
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
          sql`${companyEmployeeDirectorySql(businessDate)} ${this.selectSql()}, link.account_id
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
      const batch2 = await this.c.env.DB.batch([
        publicEmployeeBindingStatement(this.c.env.DB),
        ...statements,
      ])

      const binding = batch2[0]
      const snapshots = batch2.slice(1)
      const bindingError = checkPublicEmployeeBindings(binding)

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
      const seen = new Set<AccountId>()

      for (const snapshot of snapshots) {
        for (const row of snapshot.results) {
          const link = z.object({ account_id: zAccountId }).safeParse(row)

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
        publicEmployeeBindingStatement(this.c.env.DB),
        toD1Statement(
          this.c.env.DB,
          sql`${companyEmployeeDirectorySql(businessDate)} ${this.selectSql()} ${source}
           ORDER BY employee.employee_code, employee.id${input.query === null ? sql` LIMIT ${input.limit} OFFSET ${input.offset}` : sql``}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`${companyEmployeeDirectorySql(businessDate)} SELECT count(*) AS total ${source}`,
        ),
      ])

      const binding = batch2[0]
      const snapshot = batch2.slice(1)
      const bindingError = checkPublicEmployeeBindings(binding)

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
      const query = input.query
      const nameSearch = toEmployeeSearchKey(query)
      const codeSearch = query.toLowerCase()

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
          (typeof name === "string" && toEmployeeSearchKey(name).includes(nameSearch)) ||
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
        publicEmployeeBindingStatement(this.c.env.DB),
        toD1Statement(
          this.c.env.DB,
          sql`${companyEmployeeDirectorySql(businessDate)} ${this.selectSql()} ${this.fromSql()}
           WHERE ${predicate} LIMIT 2`,
        ),
      ])

      const binding = batch2[0]
      const rows = batch2[1]
      const bindingError = checkPublicEmployeeBindings(binding)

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
      id: restoreOpaqueWorkforceId("employee", row.id),
      officialName: row.official_name,
      employeeCode: row.employee_code,
      email: row.email,
      phone: row.phone,
      employment:
        row.employment_id === null || row.employment_status === null
          ? null
          : Object.freeze({
              id: restoreOpaqueWorkforceId("employment", row.employment_id),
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
