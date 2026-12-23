import { createFactory } from "hono/factory"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import type { SystemHonoEnv } from "@/api/http/system/system-factory"

export const companyFactory = createFactory<CompanyHttpEnvironment>()
export const externalIdentityFactory = createFactory<
  SystemHonoEnv & { Bindings: { COMPANY_TIME_ZONE?: string } }
>()
