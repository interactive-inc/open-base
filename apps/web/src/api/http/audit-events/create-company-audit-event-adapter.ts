import {
  openCompanyAuditEvents,
  type CompanyAuditEvents,
} from "@/lib/company/operations/open-company-audit-events"
import type { Context } from "@open-base/core/lib/database/execution-context"

export type CompanyAuditExportRows = Awaited<ReturnType<CompanyAuditEvents["export"]>>

/** Companyの公開監査projectionを製品audit compositionへ接続する。 */
export function createCompanyAuditEventAdapter(context: Context): CompanyAuditEvents {
  return openCompanyAuditEvents(context)
}
