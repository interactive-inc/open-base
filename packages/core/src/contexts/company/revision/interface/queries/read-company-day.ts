import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CompanyUnavailableError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyDaySql } from "@open-base/core/company/revision/interface/queries/company-day-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  /** `CompanyDaySql` の CTE に続ける SELECT。CTE を足すときは、読点から書き始める。 */
  selection: SQL
  /** この従業員だけを読む。識別子を `id` の一列で返す副問い合わせを渡す。 */
  employees?: SQL
  /** 省くと、会社の営業日で今日を読む。 */
  asOf?: CalendarDate
}>

/** 会社のある日の状態を、一つの SELECT で読む。 */
export class ReadCompanyDay {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute<Row>(props: Props): Promise<ReadonlyArray<Row> | CompanyUnavailableError> {
    const date =
      props.asOf ??
      new ResolveCompanyBusinessDateService().resolve({
        now: this.c.var.now().toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

    if (date instanceof Error) {
      return new CompanyUnavailableError(
        "会社営業日を解決できません",
        "company_timezone_unavailable",
        { cause: date },
      )
    }

    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`${new CompanyDaySql().execute({ date, employees: props.employees })} ${props.selection}`,
      ).all<Row>()

      return rows.results
    } catch (cause) {
      return new CompanyUnavailableError("会社の状態を読み出せません", "company_day_unavailable", {
        cause,
      })
    }
  }
}
