import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/restore-workforce-id.definition"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { z } from "zod"

type Context = Readonly<{ env: CompanyContext["env"] }>
type Query = Readonly<{
  accountIds?: ReadonlyArray<string>
  employeeIds?: ReadonlyArray<string>
  asOf?: CalendarDate
}>
const rowSchema = z.object({ account_id: z.string(), employee_id: z.string() })

/** 終了と取消を旧対応で補わず、同じ営業日のAccount対応を一括して読む。 */
export class CompanyAccountEmployeeLinksReadAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(query: Query): Promise<ReadonlyArray<AccountEmployeeLink> | Error> {
    if (query.accountIds?.length === 0 || query.employeeIds?.length === 0) return []
    const asOf =
      query.asOf ??
      resolveCompanyBusinessDate({
        now: this.c.env.NOW ?? new Date().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })
    if (asOf instanceof Error) return asOf
    try {
      const filters = [
        sql`revision.state = 'active'`,
        sql`(revision.effective_to IS NULL OR ${asOf} < revision.effective_to)`,
        sql`json_extract(revision.attributes_json, '$.accountId') = link.account_id`,
        sql`json_extract(revision.attributes_json, '$.employeeId') = link.employee_id`,
      ]
      for (const [column, ids] of [
        [sql`link.account_id`, query.accountIds],
        [sql`link.employee_id`, query.employeeIds],
      ] satisfies ReadonlyArray<readonly [SQL, ReadonlyArray<string> | undefined]>) {
        if (ids === undefined) continue
        filters.push(
          sql`${column} IN (SELECT value FROM json_each(${JSON.stringify([...new Set(ids)])}))`,
        )
      }
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT link.account_id, link.employee_id
        FROM company_account_employee_resource_bindings link
        JOIN company_resource_revisions revision
          ON revision.organization_id = link.organization_id
          AND revision.resource_type = 'account-employee-link'
          AND revision.resource_id = link.resource_id
          AND revision.revision = (
            SELECT current_link.revision FROM company_resource_revisions current_link
            WHERE current_link.organization_id = link.organization_id
              AND current_link.resource_type = 'account-employee-link'
              AND current_link.resource_id = link.resource_id
              AND current_link.effective_from <= ${asOf}
            ORDER BY current_link.effective_from DESC, current_link.revision DESC LIMIT 1)
        WHERE ${sql.join(filters, sql` AND `)}
        ORDER BY link.employee_id, link.account_id`,
      ).all()
      if (!rows.success) return new Error("Company Account links are unavailable")
      const parsed = z.array(rowSchema).safeParse(rows.results)
      if (!parsed.success) return parsed.error
      if (
        new Set(parsed.data.map((row) => row.account_id)).size !== parsed.data.length ||
        new Set(parsed.data.map((row) => row.employee_id)).size !== parsed.data.length
      ) {
        return new Error("Company Account links are ambiguous")
      }
      return parsed.data.map((row) =>
        Object.freeze({
          accountId: restoreWorkforceId("system_account", row.account_id),
          employeeId: restoreWorkforceId("employee", row.employee_id),
        }),
      )
    } catch (cause) {
      return new Error("failed to read Company Account links", { cause })
    }
  }
}
