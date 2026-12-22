import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyEmploymentResourceHistoryAdapter } from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-history.adapter"

export type CompanyEmploymentResourceHistoryPort = Readonly<{
  read: CompanyEmploymentResourceHistoryAdapter["read"]
}>

export const OpenCompanyEmploymentResourceHistory: new (
  c: Context,
) => CompanyEmploymentResourceHistoryPort = CompanyEmploymentResourceHistoryAdapter
