import type { Bindings } from "@/bindings"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { RefreshCompanyToday } from "@open-base/core/company/revision/interface/operations/refresh-company-today"
import { createContext } from "@open-base/core/lib/database/create-context"

/** 会社の日付が変わった後に、今日の従業員、部署、所属、上長の表を作り直す定期の処理。同じ日の二度目からは何もしない。 */
export async function runScheduledCompanyTodayRefresh(
  input: Readonly<{ env: Pick<Bindings, "DB" | "COMPANY_TIME_ZONE">; clock: () => Date }>,
): Promise<boolean | Error> {
  const now = input.clock()
  const businessDate = new ResolveCompanyBusinessDateService().resolve({
    timeZone: input.env.COMPANY_TIME_ZONE,
    now: now.toISOString(),
  })
  if (businessDate instanceof Error) {
    return businessDate
  }
  return new RefreshCompanyToday(createContext(input.env.DB, () => now)).execute({ businessDate })
}
