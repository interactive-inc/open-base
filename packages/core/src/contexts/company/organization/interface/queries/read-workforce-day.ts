import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import {
  type CompanyOperationError,
  CompanyUnavailableError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyDaySql } from "@open-base/core/company/revision/interface/queries/company-day-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { type SQL, sql } from "drizzle-orm"

type Props = Readonly<{
  asOf: CalendarDate
  /** 省くと全ての従業員を読む。渡すと、この従業員と、この従業員の上長になったことのある人だけを読む。 */
  employeeId?: EmployeeId
}>

type RevisionRow = Readonly<{ company_revision: number; organization_revision: number | null }>

type EmployeeRow = Readonly<{
  id: EmployeeId
  code: string | null
  revision: number
  status: EmploymentStatus
  employment_id: string | null
}>

type PeriodRow = Readonly<{
  resource_type: ResourceRevisionValue["type"]
  resource_id: string
  revision: number
  attributes_json: string
  starts_on: CalendarDate
  ends_on: CalendarDate | null
}>

/** ある日の部署、従業員の状態、上長、アカウントの対応を、台帳の一つの版から読む。過去の日付にも同じ答えを返す。 */
export class ReadWorkforceDay {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<WorkforceDayValue | CompanyOperationError> {
    try {
      const loaded = await this.c.env.DB.batch(
        [this.revisions(), this.employees(props), this.periods(props)].map((statement) =>
          toD1Statement(this.c.env.DB, statement),
        ),
      )

      const revisions = loaded[0]?.results[0] as RevisionRow | undefined

      if (revisions === undefined || revisions.organization_revision === null) {
        throw new Error("company organization is not initialized")
      }

      const day = WorkforceDayValue.create({
        asOf: props.asOf,
        companyRevision: revisions.company_revision,
        organizationRevision: revisions.organization_revision,
        employees: (loaded[1]?.results as EmployeeRow[]).map((row) => ({
          id: row.id,
          code: row.code,
          revision: row.revision,
          status: row.status,
          employmentId: row.employment_id,
        })),
        resources: (loaded[2]?.results as PeriodRow[]).map((row) => this.toResource(row)),
      })

      return day instanceof Error
        ? new CompanyUnavailableError(
            "人事ライフサイクルの保存状態が不正です",
            "lifecycle_projection_mismatch",
            { cause: day },
          )
        : day
    } catch (cause) {
      return new CompanyUnexpectedError("基準日現在の人事状態を取得できません", { cause })
    }
  }

  private revisions(): SQL {
    return sql`SELECT organization.revision AS company_revision, state.revision AS organization_revision
      FROM company_organizations AS organization
      LEFT JOIN company_organization_lifecycle_states AS state ON state.id = 1
      WHERE organization.id = ${CompanyOrganizationIdValue.DEFAULT}`
  }

  /** 雇用の記録を作らずに退職として登録した人は、台帳に雇用が無いので、発令の記録から見分ける。 */
  private employees(props: Props): SQL {
    return sql`${new CompanyDaySql().execute({
      date: props.asOf,
      employees: props.employeeId === undefined ? undefined : this.scope(props.employeeId),
    })} SELECT employee.id, employee.code, COALESCE(history.revision, 0) AS revision,
        CASE employee.status WHEN 'active' THEN 'ACTIVE' WHEN 'leave' THEN 'ON_LEAVE' WHEN 'retired' THEN 'TERMINATED'
          ELSE CASE WHEN EXISTS (
            SELECT 1 FROM company_personnel_actions AS action
            WHERE action.employee_id = employee.id AND action.kind = 'initial_state'
              AND action.event_on <= ${props.asOf} AND json_extract(action.summary_json, '$.status') IN ('retired', 'terminated')
          ) THEN 'TERMINATED' ELSE 'PRE_HIRE' END
        END AS status,
        CASE WHEN employee.status IN ('active', 'leave') THEN employee.employment_id END AS employment_id
      FROM day_employees AS employee
      LEFT JOIN company_employee_lifecycle_revisions AS history ON history.employee_id = employee.id
      ORDER BY employee.id`
  }

  private periods(props: Props): SQL {
    const select = (
      condition: SQL,
    ) => sql`SELECT resource_type, resource_id, revision, attributes_json,
        starts_on, ends_on
      FROM company_resource_effective_periods
      WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND starts_on <= ${props.asOf}
        AND (ends_on IS NULL OR ends_on > ${props.asOf}) AND ${condition}`

    const definitions = select(
      sql`resource_type IN ('organization-unit', 'responsibility', 'authority-scope')`,
    )

    const personal = sql`resource_type IN ('assignment', 'reporting-relation', 'responsibility-assignment', 'account-employee-link')`

    // 一人だけを読むときは、その人を指したことのある記録に絞ってから期間を作る。全員の期間は作らない。
    return props.employeeId === undefined
      ? sql`${definitions} UNION ALL ${select(personal)}`
      : sql`${definitions} UNION ALL ${select(sql`${personal} AND resource_id IN (
          SELECT resource_id FROM company_resource_revisions
          WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT}
            AND json_extract(attributes_json, '$.employeeId') = ${props.employeeId}
          UNION
          SELECT resource_id FROM company_resource_revisions
          WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT}
            AND json_extract(attributes_json, '$.holderId') = ${props.employeeId}
        )`)}`
  }

  private scope(employeeId: EmployeeId): SQL {
    return sql`SELECT ${employeeId} AS id UNION
      SELECT json_extract(attributes_json, '$.managerEmployeeId') FROM company_resource_revisions
      WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'reporting-relation'
        AND json_extract(attributes_json, '$.employeeId') = ${employeeId}`
  }

  private toResource(row: PeriodRow): ResourceRevisionValue {
    const resource = ResourceRevisionValue.restore({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: row.resource_type,
      id: row.resource_id,
      revision: row.revision,
      state: "active",
      effectiveFrom: row.starts_on,
      effectiveTo: row.ends_on,
      attributes: JSON.parse(row.attributes_json),
    })

    if (resource instanceof Error) {
      throw resource
    }

    return resource
  }
}
