import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Props = Readonly<{
  companyRevision: number
  /** 組織の版。部署、所属、上長、責任が変わるたびに進む。 */
  revision: number
  units: ReadonlyArray<OrganizationUnitPeriodValue>
}>

/** 一つの版で読み取った、取り消していない組織単位の期間。 */
export class OrganizationUnitSnapshotValue {
  readonly companyRevision
  readonly revision
  readonly units

  constructor(props: Props) {
    this.companyRevision = props.companyRevision
    this.revision = props.revision
    this.units = props.units
    Object.freeze(this)
  }

  /** その日に有効な組織単位の期間。開始日を含み、終了日は含まない。 */
  activeOn(on: CalendarDate): ReadonlyArray<OrganizationUnitPeriodValue> {
    return this.units.filter((period) => new HalfOpenPeriod(period).containsDate(on))
  }

  findActiveOn(
    organizationUnitId: string,
    on: CalendarDate,
  ): OrganizationUnitPeriodValue | undefined {
    return this.activeOn(on).find((period) => period.organizationUnitId === organizationUnitId)
  }

  /** 親にする組織単位。コードを省けば最上位の組織。 */
  findParentOn(code: string | null, on: CalendarDate): OrganizationUnitPeriodValue | undefined {
    return this.activeOn(on).find((period) =>
      code === null ? period.kind === "COMPANY" : period.code === code,
    )
  }

  /** 変えてよい組織単位。最上位の組織は含まない。 */
  findDepartmentOn(code: string, on: CalendarDate): OrganizationUnitPeriodValue | undefined {
    return this.activeOn(on).find((period) => period.kind !== "COMPANY" && period.code === code)
  }
}
