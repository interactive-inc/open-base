import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createContext } from "@open-base/core/lib/database/execution-context"
import type { CompanyHttpContext } from "@/lib/company/request-environment/company-request-environment"

/** Company のルートだけを組み立てるテストでも、本番と同じ実行環境をリクエストごとに設定する。 */
export function setCompanyExecution(c: CompanyHttpContext, database: D1Database, now?: () => Date) {
  const variables = createContext(database, now).var
  c.set("database", variables.database)
  c.set("revisions", variables.revisions)
  c.set("wallTime", variables.wallTime)
  c.set("uuid", variables.uuid)
  c.set("now", variables.now)
  c.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
  c.set("companyClock", variables.now)
}
