import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{ employeeId: string; today: string }>

/** 退職後の確認対象は、最後に終了した雇用の版と排他的な終了日。再雇用中や期間の分からない人には返さない。 */
export class ReadRecoveryTarget {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`WITH periods AS (
 SELECT resource_id,revision,starts_on,ends_on FROM company_resource_effective_periods
 WHERE organization_id=${CompanyOrganizationIdValue.DEFAULT}
 AND resource_type='employment' AND json_extract(attributes_json,'$.employeeId')=${props.employeeId}
 AND starts_on<=${props.today}
 )
 SELECT resource_id AS employment_id, revision AS employment_revision,starts_on,ends_on,
 (SELECT revision FROM company_organizations WHERE id=${CompanyOrganizationIdValue.DEFAULT}) AS company_revision
 FROM periods WHERE ends_on<=${props.today} AND NOT EXISTS(SELECT 1 FROM periods WHERE ends_on IS NULL OR ends_on>${props.today})
 ORDER BY ends_on DESC,starts_on DESC,resource_id LIMIT 1`,
    )

    return statement.first<{
      employment_id: string
      employment_revision: number
      starts_on: string
      ends_on: string
      company_revision: number
    }>()
  }
}
