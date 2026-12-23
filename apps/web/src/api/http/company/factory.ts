import { createFactory } from "hono/factory"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"

export const companyFactory = createFactory<CompanyHttpEnvironment>()
