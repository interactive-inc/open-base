import type { CompanyResourceType } from "@/contexts/company/revision/domain/catalogs/company-resource-type.catalog"
import type { CalendarDate } from "@/contexts/company/kernel/domain/definitions/calendar-date.definition"

export type ReferencePeriod = Readonly<{
  organizationId: string
  type: CompanyResourceType
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: CalendarDate
  effectiveTo: CalendarDate | null
}>
