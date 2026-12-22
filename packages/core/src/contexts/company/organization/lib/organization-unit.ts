import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { WorkforcePeriodVersion } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/lib/workforce-id"

export type OrganizationUnitKind = (typeof organizationUnitKinds)[number]

/**
 * OrgUnit identity に対する有効期間付きの名称・分類・親子関係。
 * 訂正は同じ periodId の新 revision、改組は新しい periodId として追記する。
 */
export type OrganizationUnitPeriod = WorkforcePeriodVersion &
  Readonly<{
    organizationUnitId: OrganizationUnitId
    code: string
    officialName: string
    kind: OrganizationUnitKind
    parentOrganizationUnitId: OrganizationUnitId | null
  }>

/** 一回のCompany組織解決で固定するOrgUnit projection。 */
export type OrganizationUnitSnapshot = Readonly<{
  revision: number
  asOf: CalendarDate
  units: ReadonlyArray<OrganizationUnitPeriod>
}>

export const organizationUnitKinds = ["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"] as const
