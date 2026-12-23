import type { AuditEventSummaryValue } from "@open-base/core/company/audit/domain/values/audit-event-summary.value"
import { auditUnavailable } from "@/api/http/audit/audit-unavailable"
import { toPublicAuditSummary } from "@/api/http/audit/to-public-audit-summary"

type AuditPage = Readonly<{
  items: ReadonlyArray<AuditEventSummaryValue>
  nextCursor: string | null
  previousCursor: string | null
}>

/** Projects a repository page into the public list contract, failing closed on any drift. */
export function toPublicAuditPage(page: AuditPage) {
  try {
    return {
      data: page.items.map(toPublicAuditSummary),
      next_cursor: page.nextCursor,
      previous_cursor: page.previousCursor,
    }
  } catch (error) {
    throw auditUnavailable(error)
  }
}
