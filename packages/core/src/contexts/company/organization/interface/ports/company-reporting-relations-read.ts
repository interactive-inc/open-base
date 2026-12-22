import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationalAuthorityReportingRelationEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority.value"

export type CompanyReportingRelationsReadResult =
  | Readonly<{
      ok: true
      companyRevision: number
      relations: ReadonlyArray<OrganizationalAuthorityReportingRelationEvidence>
    }>
  | Readonly<{ ok: false; cause: unknown }>

export type CompanyReportingRelationsReadPort = Readonly<{
  readSnapshot(asOf: CalendarDate): Promise<CompanyReportingRelationsReadResult>
  readRevision(): Promise<
    Readonly<{ ok: true; revision: number }> | Readonly<{ ok: false; cause: unknown }>
  >
}>
