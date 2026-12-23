import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"

export type ReferencePeriod = Readonly<{
  organizationId: string
  type: ResourceRevisionValue["type"]
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: CalendarDate
  effectiveTo: CalendarDate | null
}>
