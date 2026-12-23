import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import type { Context } from "hono"

/** Company のルートだけを組み立てるテストでも、本番と同じ実行環境をリクエストごとに設定する。 */
export function setCompanyExecution(
  c: Context<CompanyHttpEnvironment>,
  database: D1Database,
  now?: () => Date,
) {
  const variables = createContext(database, now).var
  c.set("database", variables.database)
  c.set("revisions", variables.revisions)
  c.set("wallTime", variables.wallTime)
  c.set("uuid", variables.uuid)
  c.set("now", variables.now)
  c.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
  c.set("companyClock", variables.now)
}
