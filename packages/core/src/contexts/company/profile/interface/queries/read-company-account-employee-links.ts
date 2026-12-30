import { hasUniqueKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyEffectiveResourceRevisionSql } from "@open-base/core/company/revision/interface/queries/company-effective-resource-revision-sql"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { z } from "zod"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"

type Query = Readonly<{
  accountIds?: ReadonlyArray<string>
  employeeIds?: ReadonlyArray<string>
  asOf?: CalendarDate
}>
const rowSchema = z.object({ account_id: z.string(), employee_id: z.string() })

/** 同じ営業日のAccount対応を、台帳からまとめて読む。 */
export class ReadCompanyAccountEmployeeLinks {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(query: Query): Promise<ReadonlyArray<AccountEmployeeLink> | Error> {
    if (query.accountIds?.length === 0 || query.employeeIds?.length === 0) {
      return []
    }

    const asOf =
      query.asOf ??
      new ResolveCompanyBusinessDateService().resolve({
        now: this.c.var.now().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

    if (asOf instanceof Error) {
      return asOf
    }

    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(link.attributes_json, '$.accountId') AS account_id,
          json_extract(link.attributes_json, '$.employeeId') AS employee_id
        FROM company_resource_revisions AS link
        WHERE link.organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND link.resource_type = 'account-employee-link'
          ${this.ownedBy("accountId", query.accountIds)} ${this.ownedBy("employeeId", query.employeeIds)}
          AND link.state = 'active' AND (link.effective_to IS NULL OR ${asOf} < link.effective_to)
          AND link.id = (
            SELECT version.id FROM company_resource_revisions AS version
            WHERE version.organization_id = link.organization_id AND version.resource_type = link.resource_type
              AND version.resource_id = link.resource_id AND version.effective_from <= ${asOf}
              AND ${sql.raw(new CompanyEffectiveResourceRevisionSql().execute({ alias: "version" }))}
            ORDER BY version.effective_from DESC, version.revision DESC LIMIT 1)
        ORDER BY employee_id, account_id`,
      ).all()

      if (!rows.success) {
        return new Error("Company Account links are unavailable")
      }

      const parsed = z.array(rowSchema).safeParse(rows.results)

      if (!parsed.success) {
        return parsed.error
      }

      if (
        !hasUniqueKeys(parsed.data, (row) => row.account_id) ||
        !hasUniqueKeys(parsed.data, (row) => row.employee_id)
      ) {
        return new Error("Company Account links are ambiguous")
      }

      return parsed.data.map((row) =>
        Object.freeze({
          accountId: WorkforceIdValue.restore("system_account", row.account_id),
          employeeId: WorkforceIdValue.restore("employee", row.employee_id),
        }),
      )
    } catch (cause) {
      return new Error("failed to read Company Account links", { cause })
    }
  }

  /** 索引を使えるように、属性の名前は文に埋め込む。 */
  private ownedBy(
    attribute: keyof AccountEmployeeLink,
    ids: ReadonlyArray<string> | undefined,
  ): SQL {
    return ids === undefined
      ? sql``
      : sql`AND json_extract(link.attributes_json, ${sql.raw(`'$.${attribute}'`)}) IN (
            SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`
  }
}
