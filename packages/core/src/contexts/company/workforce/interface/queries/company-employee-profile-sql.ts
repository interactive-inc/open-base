import { sql, type SQL } from "drizzle-orm"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyEffectiveResourceRevisionSql } from "@open-base/core/company/revision/interface/queries/company-effective-resource-revision-sql"

type Props = Readonly<{
  businessDate: string
}>

/**
 * businessDate の会社営業日に、従業員ごとの台帳の版から氏名、従業員 code、連絡先を読む CTE を返す。
 *
 * 退職者と入社前の従業員も対象にするので、会社営業日に有効な版を優先し、無ければ最も新しい版を使う。選んだ
 * 従業員の版が取消なら行を返さない。人の記録が欠けた場合は氏名と連絡先を NULL で返す。訂正された版は時点の
 * 読み取りと同じ規則で候補から外す。
 *
 * 利用側は最後の CTE `employee_profiles` に対して SELECT を続ける。
 */
export class CompanyEmployeeProfileSql {
  execute(props: Props): SQL {
    return sql`WITH ranked_profiles AS (
    SELECT resource.*, row_number() OVER (
      PARTITION BY resource_type, resource_id
      ORDER BY CASE WHEN effective_from <= ${props.businessDate} AND (effective_to IS NULL OR ${props.businessDate} < effective_to)
          THEN 0 ELSE 1 END,
        effective_from DESC, revision DESC) AS profile_rank
    FROM company_resource_revisions AS resource
    WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type IN ('person', 'employee')
      AND ${
        // 版の選び方は別名だけを埋め込む固定の条件。値を含まない。
        sql.raw(new CompanyEffectiveResourceRevisionSql().execute({ alias: "resource" }))
      }
  ),
  profiles AS (SELECT * FROM ranked_profiles WHERE profile_rank = 1 AND state = 'active'),
  employee_profiles AS (
    SELECT employee.resource_id AS id,
      json_extract(employee.attributes_json, '$.employeeCode') AS employee_code,
      json_extract(person.attributes_json, '$.officialName') AS official_name,
      json_extract(person.attributes_json, '$.email') AS email,
      json_extract(person.attributes_json, '$.phone') AS phone
    FROM profiles AS employee
    LEFT JOIN profiles AS person ON person.resource_type = 'person'
      AND person.resource_id = json_extract(employee.attributes_json, '$.personId')
    WHERE employee.resource_type = 'employee'
  )`
  }
}
