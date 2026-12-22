import { createFactory } from "hono/factory"
import type { CompanyHttpEnvironment } from "@/lib/company/request-environment/company-request-environment"
import type { SystemHonoEnv } from "@/lib/system/request-environment/system-factory"

export const companyFactory = createFactory<CompanyHttpEnvironment>()
export const externalIdentityFactory = createFactory<
  SystemHonoEnv & { Bindings: { COMPANY_TIME_ZONE?: string } }
>()
