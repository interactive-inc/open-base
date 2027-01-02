import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyLedgerDaySql } from "@open-base/core/company/revision/interface/queries/company-ledger-day-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { EndAccountDelegations } from "@open-base/core/approval/workflow/interface/operations/end-account-delegations"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  date: string
  /** 同じバッチで台帳に書いた記録。今日の表が `date` を写していれば、これに関わる従業員の行だけを直す。 */
  touched: ReadonlyArray<Pick<ResourceRevisionValue, "type" | "id">>
}>

/**
 * 今日の表（従業員、部署、所属、上長、外部のアカウント）を、台帳から作り直す。
 *
 * 表は `date` の台帳の写しで、写した日を会社の行に残す。台帳にある記録の行だけを置き換え、チームの行には触れない。
 * 従業員と部署の行はほかの記録が指すので、その日に無くても消さず、`removed_at` と `archived_at` を付けて残す。
 */
export class CompanyTodayAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 台帳に書いた文の後ろに置く文。 */
  prepare(props: Props): ReadonlyArray<D1PreparedStatement> {
    const ledger = new CompanyLedgerDaySql()
    const organizationId = CompanyOrganizationIdValue.DEFAULT
    const employees = sql`(SELECT id FROM asked_employees)`

    const asked = sql`WITH asked AS MATERIALIZED (
      SELECT ${props.date} AS date, ${organizationId} AS organization_id, 0 AS is_projected
    )`

    const units = sql`${asked}, ${ledger.units()}, removed_units AS (
      SELECT json_extract(record.attributes_json, '$.organizationUnitId') AS id
      FROM asked CROSS JOIN company_resource_heads AS record ON record.organization_id = asked.organization_id
        AND record.resource_type = 'organization-unit'
      EXCEPT SELECT id FROM ledger_units
    )`

    const scope = this.employees(props)
    const people = sql`${asked}, ${scope}, ${ledger.execute({ employees })}`
    const scoped = sql`${asked}, ${scope}`

    return [
      sql`${units}, ${scope} DELETE FROM company_assignments
        WHERE employee_id IN ${employees} OR unit_id IN (SELECT id FROM removed_units)`,
      sql`${units}, ${scope} DELETE FROM company_reporting_lines
        WHERE employee_id IN ${employees} OR unit_id IN (SELECT id FROM removed_units)`,
      sql`${scoped} DELETE FROM company_external_accounts WHERE employee_id IN ${employees}`,

      // コードを入れ替えても一意の索引に当たらないよう、変わる部署は先に仮のコードにする。
      sql`${units} UPDATE company_units SET code = '#projection:' || company_units.rowid
        FROM ledger_units AS unit WHERE unit.id = company_units.id AND unit.code <> company_units.code`,
      sql`${units} UPDATE company_units SET archived_at = ${props.date}
        WHERE id IN (SELECT id FROM removed_units) AND archived_at IS NULL`,
      sql`${units} INSERT INTO company_units (id, code, name, kind, parent_id)
        SELECT id, code, name, kind, parent_id FROM ledger_units WHERE true
        ON CONFLICT (id) DO UPDATE SET
          code = excluded.code, name = excluded.name, kind = excluded.kind, parent_id = excluded.parent_id,
          archived_at = NULL
        WHERE (company_units.code, company_units.name, company_units.kind, company_units.parent_id,
          company_units.archived_at)
          IS NOT (excluded.code, excluded.name, excluded.kind, excluded.parent_id, NULL)`,

      // アカウントとの対応が切れた時、または新しい雇用に切り替わった時に、旧い対応での委任を閉じる。
      new EndAccountDelegations().prepare({
        at: this.c.var.now(),
        accounts: sql`${people}
          SELECT prior.account_id FROM asked_employees
          JOIN company_employees AS prior ON prior.id = asked_employees.id
          LEFT JOIN ledger_employees AS current ON current.id = prior.id
          WHERE prior.account_id IS NOT NULL AND (
            current.account_id IS NOT prior.account_id
            OR (current.status IN ('active','leave') AND prior.employment_id <> current.employment_id)
          )`,
      }),
      sql`${scoped} UPDATE company_employees SET code = NULL, account_id = NULL WHERE id IN ${employees}`,
      sql`${people} INSERT INTO company_employees
        (id, name, code, email, phone, account_id, status, employment_id, removed_at, created_at, updated_at)
        SELECT record.resource_id, coalesce(today.name, json_extract(person.attributes_json, '$.officialName')),
          ${this.free("code")}, today.email, today.phone, ${this.free("account_id")},
          coalesce(today.status, 'inactive'), today.employment_id,
          CASE WHEN today.id IS NULL THEN asked.date END, record.updated_at, record.updated_at
        FROM asked_employees CROSS JOIN asked
        JOIN company_resource_heads AS record ON record.organization_id = asked.organization_id
          AND record.resource_type = 'employee' AND record.resource_id = asked_employees.id
        LEFT JOIN ledger_employees AS today ON today.id = record.resource_id
        LEFT JOIN company_resource_heads AS person ON person.organization_id = asked.organization_id
          AND person.resource_type = 'person'
          AND person.resource_id = json_extract(record.attributes_json, '$.personId')
        WHERE true
        ON CONFLICT (id) DO UPDATE SET
          name = excluded.name, code = excluded.code, email = excluded.email, phone = excluded.phone,
          account_id = excluded.account_id, status = excluded.status, employment_id = excluded.employment_id,
          removed_at = CASE WHEN excluded.removed_at IS NOT NULL
            THEN coalesce(company_employees.removed_at, excluded.removed_at) END,
          updated_at = max(company_employees.updated_at, excluded.updated_at)`,

      sql`${people} INSERT INTO company_assignments (employee_id, unit_id, type, position)
        SELECT employee_id, unit_id, type, position FROM ledger_assignments`,
      sql`${people} INSERT INTO company_reporting_lines (employee_id, unit_id, manager_employee_id)
        SELECT employee_id, unit_id, manager_employee_id FROM ledger_reporting_lines`,
      sql`${people} INSERT INTO company_external_accounts
        (id, employee_id, provider, subject, workspace, handle, display_name, url)
        SELECT id, employee_id, provider, subject, workspace, handle, display_name, url
        FROM ledger_external_accounts`,

      sql`UPDATE company_organizations SET projected_on = ${props.date}
        WHERE id = ${organizationId} AND projected_on IS NOT ${props.date}`,
    ].map((statement) => toD1Statement(this.c.env.DB, statement))
  }

  /**
   * 行を直す従業員。今日の表が別の日を写していれば台帳の全ての従業員、同じ日なら `touched` の記録に関わる人物の
   * 従業員。記録が前に指していた相手も入れる。
   */
  private employees(props: Props): SQL {
    const touched = JSON.stringify(props.touched.map((record) => [record.type, record.id]))

    return sql`touched AS MATERIALIZED (
      SELECT version.resource_type, version.resource_id, version.attributes_json
      FROM asked CROSS JOIN company_resource_revisions AS version
        ON version.organization_id = asked.organization_id AND (version.resource_type, version.resource_id) IN (
          SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(${touched})
        )
    ),
    touched_people AS MATERIALIZED (
      SELECT CASE resource_type WHEN 'person' THEN resource_id ELSE json_extract(attributes_json, '$.personId') END AS id
      FROM touched
      UNION
      SELECT json_extract(employee.attributes_json, '$.personId')
      FROM asked CROSS JOIN touched CROSS JOIN company_resource_heads AS employee
        ON employee.organization_id = asked.organization_id AND employee.resource_type = 'employee'
        AND employee.resource_id = json_extract(touched.attributes_json, '$.employeeId')
    ),
    asked_employees AS MATERIALIZED (
      SELECT record.resource_id AS id
      FROM asked CROSS JOIN company_organizations AS organization
        ON organization.id = asked.organization_id AND organization.projected_on IS NOT asked.date
      CROSS JOIN company_resource_heads AS record
        ON record.organization_id = asked.organization_id AND record.resource_type = 'employee'
      UNION
      SELECT employee.resource_id FROM asked CROSS JOIN touched_people CROSS JOIN company_resource_revisions AS employee
        ON employee.organization_id = asked.organization_id AND +employee.resource_type = 'employee'
        AND json_extract(employee.attributes_json, '$.personId') = +touched_people.id
    )`
  }

  /** 別の人が既に持つ値は写さない。取り込んだ古い記録の重なりで、変更の保存を止めないため。 */
  private free(column: "code" | "account_id"): SQL {
    const name = sql.raw(column)

    return sql`CASE WHEN NOT EXISTS (
      SELECT 1 FROM company_employees AS other WHERE other.${name} = today.${name} AND other.id <> today.id
    ) THEN today.${name} END`
  }
}
