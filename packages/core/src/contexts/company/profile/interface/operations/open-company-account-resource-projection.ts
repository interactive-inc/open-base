import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAccountResourceProjectionAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-resource-projection.adapter"

export type CompanyAccountResourceProjectionPort = Readonly<{
  prepare: CompanyAccountResourceProjectionAdapter["prepare"]
}>

export const OpenCompanyAccountResourceProjection: new (
  c: Context,
) => CompanyAccountResourceProjectionPort = CompanyAccountResourceProjectionAdapter
