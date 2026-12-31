import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { CompanyResourceAttributesValue } from "@open-base/core/company/revision/domain/values/company-resource-attributes.value"

/**
 * これから足す資源の版。まだ検証していないので、属性の中身は分からないものとして扱う。各所有者が自分の資源の版を
 * これで並べ、`CompanyChangeValue` が一つの変更として検証する。
 */
export type CompanyResourceDraft = Readonly<{
  organizationId: string
  type: CompanyResourceAttributesValue["type"]
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: CalendarDate
  effectiveTo: CalendarDate | null
  attributes: Readonly<Record<string, unknown>>
}>
