import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyWorkforceResourceProjectionAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/company-workforce-resource-projection.adapter"

export type CompanyWorkforceResourceProjectionPort = Readonly<{
  prepare: CompanyWorkforceResourceProjectionAdapter["prepare"]
}>

export const OpenCompanyWorkforceResourceProjection: new (
  c: Context,
) => CompanyWorkforceResourceProjectionPort = CompanyWorkforceResourceProjectionAdapter
