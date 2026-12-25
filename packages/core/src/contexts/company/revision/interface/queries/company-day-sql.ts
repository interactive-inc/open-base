import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyLedgerDaySql } from "@open-base/core/company/revision/interface/queries/company-ledger-day-sql"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  date: string
  /** この従業員だけを読む。識別子を `id` の一列で返す副問い合わせを渡す。省くと全ての従業員を読む。 */
  employees?: SQL
}>

/**
 * `date` の会社の状態を、次の CTE で返す。利用側は続けて SELECT を書く。
 *
 * - `day_employees(id, code, name, email, phone, account_id, status, employment_id)`: その日の名簿。`status` は
 *   active（在籍）、leave（休職）、retired（退職）、inactive（入社前か雇用が無い）
 * - `day_units(id, code, name, kind, parent_id)`: その日にある部署。持ち主が一員を決めるチームは含まない
 * - `day_assignments(employee_id, unit_id, type, position)`: 在籍と休職の人の所属。`type` は primary か concurrent
 * - `day_reporting_lines(employee_id, unit_id, manager_employee_id)`: 上長
 * - `day_external_accounts(id, employee_id, provider, subject, workspace, handle, display_name, url)`: 外部のアカウント
 * - `day_unit_managers(unit_id, employee_id)`: 部署の責任者
 *
 * 今日の表が `date` を写していればその表から、違えば台帳から読む。どちらを読むかは文の中で決まるので、
 * 日付が変わった直後や過去の日付でも、同じ照会が正しい答えを返す。
 */
export class CompanyDaySql {
  execute(props: Props): SQL {
    const scope = (column: string) =>
      props.employees === undefined
        ? sql``
        : sql`AND ${sql.raw(column)} IN (SELECT id FROM (${props.employees}))`

    const ledger = new CompanyLedgerDaySql()

    return sql`WITH RECURSIVE asked AS MATERIALIZED (
    SELECT ${props.date} AS date, id AS organization_id, projected_on IS ${props.date} AS is_projected
    FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT}
  ),
  ${ledger.execute(props)},
  ${ledger.managers()},
  day_employees AS (
    SELECT id, code, name, email, phone, account_id, status, employment_id FROM company_employees
    WHERE (SELECT is_projected FROM asked) = 1 AND removed_at IS NULL ${scope("id")}
    UNION ALL
    SELECT id, code, name, email, phone, account_id, status, employment_id FROM ledger_employees
  ),
  day_units AS (
    SELECT id, code, name, kind, parent_id FROM company_units
    WHERE (SELECT is_projected FROM asked) = 1 AND membership = 'appointed' AND archived_at IS NULL
    UNION ALL SELECT id, code, name, kind, parent_id FROM ledger_units
  ),
  day_assignments AS (
    SELECT employee_id, unit_id, type, position FROM company_assignments
    WHERE (SELECT is_projected FROM asked) = 1 ${scope("employee_id")}
    UNION ALL SELECT employee_id, unit_id, type, position FROM ledger_assignments
  ),
  day_reporting_lines AS (
    SELECT employee_id, unit_id, manager_employee_id FROM company_reporting_lines
    WHERE (SELECT is_projected FROM asked) = 1 ${scope("employee_id")}
    UNION ALL SELECT employee_id, unit_id, manager_employee_id FROM ledger_reporting_lines
  ),
  day_external_accounts AS (
    SELECT id, employee_id, provider, subject, workspace, handle, display_name, url FROM company_external_accounts
    WHERE (SELECT is_projected FROM asked) = 1 ${scope("employee_id")}
    UNION ALL
    SELECT id, employee_id, provider, subject, workspace, handle, display_name, url FROM ledger_external_accounts
  )`
  }
}
