import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAssignmentResourceHistoryAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-assignment-resource-history.adapter"

export type CompanyAssignmentResourceHistoryPort = Readonly<{
  read: CompanyAssignmentResourceHistoryAdapter["read"]
}>

export const OpenCompanyAssignmentResourceHistory: new (
  c: Context,
) => CompanyAssignmentResourceHistoryPort = CompanyAssignmentResourceHistoryAdapter
