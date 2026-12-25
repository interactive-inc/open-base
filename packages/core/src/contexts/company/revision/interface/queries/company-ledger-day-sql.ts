import { CompanyEffectiveResourceRevisionSql } from "@open-base/core/company/revision/interface/queries/company-effective-resource-revision-sql"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  /** この従業員だけを作る。識別子を一列で返す副問い合わせを渡す。省くと全ての従業員を作る。 */
  employees?: SQL
}>

/**
 * ある日の会社の状態を台帳から作る CTE の並びを返す。今日の表への書き込みと、今日の表を使えない日の照会が、
 * この同じ規則を使う。
 *
 * 前に CTE `asked(date, organization_id, is_projected)` を一行で置く。`is_projected` が 1 なら台帳を読まずに空を返す。
 *
 * 取り込んだ古い記録に食い違いがあっても全体を失敗させない。同じコードや二つの主務は決まった順で一つを選び、相手の
 * いない関係は出さない。雇用形態は読まないので、決まりの外の値があってもよい。
 */
export class CompanyLedgerDaySql {
  execute(props: Props): SQL {
    const scope =
      props.employees === undefined
        ? sql``
        : sql`AND record.resource_id IN (SELECT id FROM (${props.employees}))`

    return sql`${this.units()},
  ledger_employees AS MATERIALIZED (
    SELECT record.resource_id AS id, person.resource_id AS person_id,
      ${this.first(sql`json_extract(employee.attributes_json, '$.employeeCode')`)} AS code,
      json_extract(person.attributes_json, '$.officialName') AS name,
      json_extract(person.attributes_json, '$.email') AS email,
      json_extract(person.attributes_json, '$.phone') AS phone,
      ${this.first(sql`json_extract(link.attributes_json, '$.accountId')`)} AS account_id,
      CASE
        WHEN employment.id IS NULL THEN 'inactive'
        WHEN employment.effective_to <= asked.date OR employment.state = 'void' THEN 'retired'
        WHEN json_extract(employment.attributes_json, '$.status') = 'ACTIVE' THEN 'active'
        WHEN json_extract(employment.attributes_json, '$.status') = 'ON_LEAVE' THEN 'leave'
        ELSE 'retired'
      END AS status,
      employment.resource_id AS employment_id
    FROM asked
    CROSS JOIN company_resource_heads AS record ON record.organization_id = asked.organization_id
      AND record.resource_type = 'employee' ${scope}
    JOIN company_resource_revisions AS employee
      ON employee.id = ${this.version("employee", sql`record.resource_id`)} AND ${this.isCurrent("employee")}
    JOIN company_resource_revisions AS person
      ON person.id = ${this.version("person", sql`json_extract(employee.attributes_json, '$.personId')`)}
      AND ${this.isCurrent("person")}
    LEFT JOIN company_resource_revisions AS employment ON employment.id = (
      SELECT id FROM (
        SELECT owned.id, owned.resource_id,
          ${this.isCurrent("owned")}
            AND json_extract(owned.attributes_json, '$.status') IN ('ACTIVE', 'ON_LEAVE') AS is_working,
          CASE WHEN owned.effective_to <= asked.date THEN owned.effective_to ELSE owned.effective_from END AS since
        FROM company_resource_revisions AS owned
        WHERE ${this.isOwned("employment", "employeeId", sql`record.resource_id`)}
          AND (owned.state = 'active' OR ${this.hasStarted("owned")})
      ) ORDER BY is_working DESC, since DESC, resource_id DESC LIMIT 1
    )
    LEFT JOIN company_resource_revisions AS link ON link.id = (
      SELECT owned.id FROM company_resource_revisions AS owned
      WHERE ${this.isOwned("account-employee-link", "employeeId", sql`record.resource_id`)}
        AND ${this.isCurrent("owned")}
      ORDER BY owned.resource_id LIMIT 1
    )
    WHERE asked.is_projected = 0
  ),
  ledger_assignments AS (
    SELECT employee_id, unit_id, type, position FROM (
      SELECT employee.id AS employee_id, json_extract(owned.attributes_json, '$.organizationUnitId') AS unit_id,
        lower(json_extract(owned.attributes_json, '$.assignmentType')) AS type,
        json_extract(owned.attributes_json, '$.positionTitle') AS position,
        row_number() OVER (
          PARTITION BY employee.id, CASE json_extract(owned.attributes_json, '$.assignmentType')
            WHEN 'PRIMARY' THEN '' ELSE json_extract(owned.attributes_json, '$.organizationUnitId') END
          ORDER BY owned.resource_id
        ) AS place
      FROM asked CROSS JOIN ledger_employees AS employee CROSS JOIN company_resource_revisions AS owned
      WHERE employee.status IN ('active', 'leave')
        AND ${this.isOwned("assignment", "employeeId", sql`employee.id`)} AND ${this.isCurrent("owned")}
        AND json_extract(owned.attributes_json, '$.organizationUnitId') IN (SELECT id FROM ledger_units)
    ) WHERE place = 1
  ),
  ledger_reporting_lines AS (
    SELECT DISTINCT employee.id AS employee_id, json_extract(owned.attributes_json, '$.organizationUnitId') AS unit_id,
      manager.resource_id AS manager_employee_id
    FROM asked CROSS JOIN ledger_employees AS employee CROSS JOIN company_resource_revisions AS owned
    JOIN company_resource_heads AS manager ON manager.organization_id = asked.organization_id
      AND manager.resource_type = 'employee' AND manager.resource_id <> employee.id
      AND manager.resource_id = json_extract(owned.attributes_json, '$.managerEmployeeId')
    WHERE employee.status IN ('active', 'leave')
      AND ${this.isOwned("reporting-relation", "employeeId", sql`employee.id`)} AND ${this.isCurrent("owned")}
      AND json_extract(owned.attributes_json, '$.organizationUnitId') IN (SELECT id FROM ledger_units)
  ),
  ledger_external_accounts AS (
    SELECT owned.resource_id AS id, employee.id AS employee_id,
      json_extract(owned.attributes_json, '$.provider') AS provider,
      json_extract(owned.attributes_json, '$.subject') AS subject,
      json_extract(owned.attributes_json, '$.workspace') AS workspace,
      json_extract(owned.attributes_json, '$.handle') AS handle,
      json_extract(owned.attributes_json, '$.displayName') AS display_name,
      json_extract(owned.attributes_json, '$.url') AS url
    FROM asked CROSS JOIN (
      SELECT id, person_id, row_number() OVER (
        PARTITION BY person_id ORDER BY status IN ('active', 'leave') DESC, id DESC
      ) AS place FROM ledger_employees
    ) AS employee CROSS JOIN company_resource_revisions AS owned
    WHERE employee.place = 1 AND ${this.isOwned("person-external-account", "personId", sql`employee.person_id`)}
      AND ${this.isCurrent("owned")}
  )`
  }

  /** 部署だけを作る CTE の並び。部署は期間ごとに別の記録で、最も新しい版だけがその期間を表す。 */
  units(): SQL {
    return sql`unit_records AS (
    SELECT json_extract(record.attributes_json, '$.organizationUnitId') AS id,
      json_extract(record.attributes_json, '$.code') AS code,
      json_extract(record.attributes_json, '$.officialName') AS name,
      json_extract(record.attributes_json, '$.kind') AS kind,
      json_extract(record.attributes_json, '$.parentOrganizationUnitId') AS parent_id,
      row_number() OVER (
        PARTITION BY json_extract(record.attributes_json, '$.organizationUnitId') ORDER BY record.resource_id
      ) AS id_place,
      row_number() OVER (
        PARTITION BY json_extract(record.attributes_json, '$.code') ORDER BY record.resource_id
      ) AS code_place
    FROM asked CROSS JOIN company_resource_heads AS record ON record.organization_id = asked.organization_id
      AND record.resource_type = 'organization-unit'
    WHERE asked.is_projected = 0 AND record.effective_from <= asked.date AND ${this.isCurrent("record")}
  ),
  ledger_units AS MATERIALIZED (
    SELECT id, code, name, kind,
      CASE WHEN parent_id IN (SELECT id FROM unit_records WHERE id_place = 1 AND code_place = 1) THEN parent_id
      END AS parent_id
    FROM unit_records WHERE id_place = 1 AND code_place = 1
  )`
  }

  /** 部署の責任者。今日の表には写さないので、いつも台帳から作る。 */
  managers(): SQL {
    return sql`day_unit_managers AS (
    SELECT DISTINCT json_extract(scope.attributes_json, '$.scopeId') AS unit_id,
      json_extract(holder.attributes_json, '$.holderId') AS employee_id
    FROM asked
    CROSS JOIN company_resource_heads AS record ON record.organization_id = asked.organization_id
      AND record.resource_type = 'responsibility-assignment'
    JOIN company_resource_revisions AS holder
      ON holder.id = ${this.version("responsibility-assignment", sql`record.resource_id`)}
      AND ${this.isCurrent("holder")} AND json_extract(holder.attributes_json, '$.holderType') = 'employee'
    JOIN company_resource_revisions AS scope
      ON scope.id = ${this.version("authority-scope", sql`json_extract(holder.attributes_json, '$.authorityScopeId')`)}
      AND ${this.isCurrent("scope")} AND json_extract(scope.attributes_json, '$.scopeType') = 'organization-unit'
    JOIN company_resource_revisions AS responsibility
      ON responsibility.id = ${this.version("responsibility", sql`json_extract(holder.attributes_json, '$.responsibilityId')`)}
      AND ${this.isCurrent("responsibility")}
      AND json_extract(responsibility.attributes_json, '$.code') IN ('MANAGER', 'department_manager')
  )`
  }

  /** 一つの記録について、その日に効いている版の識別子を返す副問い合わせ。取り消しの版が選ばれることもある。 */
  private version(type: ResourceRevisionValue["type"], id: SQL): SQL {
    return sql`(
      SELECT version.id FROM company_resource_revisions AS version
      WHERE version.organization_id = asked.organization_id AND version.resource_type = ${sql.raw(`'${type}'`)}
        AND version.resource_id = ${id} AND version.effective_from <= asked.date
        AND ${sql.raw(new CompanyEffectiveResourceRevisionSql().execute({ alias: "version" }))}
      ORDER BY version.effective_from DESC, version.revision DESC LIMIT 1
    )`
  }

  private isCurrent(alias: string): SQL {
    return sql.raw(
      `${alias}.state = 'active' AND (${alias}.effective_to IS NULL OR asked.date < ${alias}.effective_to)`,
    )
  }

  /**
   * `owned` が、属性で `owner` を指す記録の、その日に効いている版である条件。
   *
   * 単項の + は、種別だけの索引を選ばせず、属性の索引で相手の記録だけを引かせるために付ける。
   */
  private isOwned(type: ResourceRevisionValue["type"], attribute: string, owner: SQL): SQL {
    return sql`owned.organization_id = asked.organization_id
      AND json_extract(owned.attributes_json, ${sql.raw(`'$.${attribute}'`)}) = +${owner}
      AND +owned.resource_type = ${sql.raw(`'${type}'`)}
      AND owned.id = ${this.version(type, sql`owned.resource_id`)}`
  }

  /** 途中からの取り消しで終わった記録か。始まる日からの取り消しなら、一日も続いていない。 */
  private hasStarted(alias: string): SQL {
    return sql.raw(`EXISTS (
            SELECT 1 FROM company_resource_revisions AS started
            WHERE started.organization_id = ${alias}.organization_id AND started.resource_type = ${alias}.resource_type
              AND started.resource_id = ${alias}.resource_id AND started.state = 'active'
              AND started.effective_from < ${alias}.effective_from
              AND ${new CompanyEffectiveResourceRevisionSql().execute({ alias: "started" })}
          )`)
  }

  /** 同じ値を持つ人が複数いれば、識別子の順で最初の人だけに値を残す。 */
  private first(value: SQL): SQL {
    return sql`CASE WHEN row_number() OVER (PARTITION BY ${value} ORDER BY record.resource_id) = 1 THEN ${value} END`
  }
}
