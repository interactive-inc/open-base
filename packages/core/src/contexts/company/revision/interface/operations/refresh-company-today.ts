import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyTodayAdapter } from "@open-base/core/company/revision/infrastructure/adapters/company-today.adapter"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{ businessDate: CalendarDate }>

/**
 * 今日の表がまだ前の日を写していれば、台帳から作り直す。作り直したかを返す。
 *
 * 入社、異動、退職の効く日は先に台帳へ書かれるので、日付が変わるだけで状態が変わる。会社の変更が無い日にも合わせる
 * ため、定期の処理から呼ぶ。台帳は変えないので、監査は残さない。
 */
export class RefreshCompanyToday {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean | Error> {
    try {
      const stale = await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 AS stale FROM company_organizations
          WHERE id = ${CompanyOrganizationIdValue.DEFAULT} AND projected_on IS NOT ${props.businessDate}`,
      ).first<number>("stale")

      if (stale === null) {
        return false
      }

      const today = new CompanyTodayAdapter(this.c)

      await this.c.env.DB.batch([...today.prepare({ date: props.businessDate, touched: [] })])

      return true
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("company today refresh failed")
    }
  }
}
