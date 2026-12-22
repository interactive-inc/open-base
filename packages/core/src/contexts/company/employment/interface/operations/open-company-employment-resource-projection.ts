import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyEmploymentResourceProjectionAdapter } from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-projection.adapter"

export type CompanyEmploymentResourceProjectionPort = Readonly<{
  prepare: CompanyEmploymentResourceProjectionAdapter["prepare"]
}>

export const OpenCompanyEmploymentResourceProjection: new (
  c: Context,
) => CompanyEmploymentResourceProjectionPort = CompanyEmploymentResourceProjectionAdapter
