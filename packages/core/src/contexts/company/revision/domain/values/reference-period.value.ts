import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

export type ReferencePeriod = Readonly<{
  organizationId: string
  type: CompanyResourceType
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: CalendarDate
  effectiveTo: CalendarDate | null
}>
