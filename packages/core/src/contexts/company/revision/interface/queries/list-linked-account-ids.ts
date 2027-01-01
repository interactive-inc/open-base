import type { Context } from "@open-base/core/lib/database/execution-context"
import { companyResourceRevisions as links } from "@open-base/core/database/schema/company/revision"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { and, eq, sql } from "drizzle-orm"
import { z } from "zod"

type Props = Readonly<{ employeeId: EmployeeId }>

/** 対応を先に解除しても点検対象から漏らさない。履歴上の候補なので現在の本人確認には使わない。 */
export class ListLinkedAccountIds {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await this.c.var.database
      .select({
        id: sql<unknown>`json_extract(${links.attributesJson}, '$.accountId')`,
      })
      .from(links)
      .where(
        and(
          eq(links.organizationId, CompanyOrganizationIdValue.DEFAULT),
          eq(links.resourceType, "account-employee-link"),
          eq(links.state, "active"),
          sql`json_extract(${links.attributesJson}, '$.employeeId') = ${props.employeeId}`,
        ),
      )

    return [...new Set(z.array(z.string().min(1)).parse(rows.map((row) => row.id)))]
  }
}
