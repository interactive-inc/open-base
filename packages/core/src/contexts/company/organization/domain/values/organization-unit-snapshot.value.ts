import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { InvalidOrganizationUnitProjectionError } from "@open-base/core/company/organization/domain/errors"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type RecordedPeriod = Readonly<{
  periodId: string
  revision: number
  organizationUnitId: string
  code: string
  officialName: string
  kind: string
  parentOrganizationUnitId: string | null
  startsOn: string
  endsOn: string | null
  isVoid: boolean
  recordedByActionId: string
  recordedAt: number | Date
}>

type Props = Readonly<{
  revision: number
  asOf: CalendarDate
  units: ReadonlyArray<OrganizationUnitPeriodValue>
}>

/** 一つの版で読み取った組織単位の期間。組織として整合するかは OrganizationStructureValue が確かめる。 */
export class OrganizationUnitSnapshotValue {
  readonly revision: number
  readonly asOf: CalendarDate
  readonly units: ReadonlyArray<OrganizationUnitPeriodValue>

  constructor(props: Props) {
    this.revision = props.revision
    this.asOf = props.asOf
    this.units = props.units
    Object.freeze(this)
  }

  /** 追記した全ての版から、期間ごとの最新の版だけを、開始日と期間の識別子の順に並べる。 */
  static restore(
    props: Readonly<{
      revision: number
      asOf: string
      history: ReadonlyArray<RecordedPeriod>
    }>,
  ): OrganizationUnitSnapshotValue {
    const latest = new Map<string, RecordedPeriod>()

    for (const recorded of props.history) {
      const current = latest.get(recorded.periodId)

      if (current === undefined || current.revision < recorded.revision) {
        latest.set(recorded.periodId, recorded)
      }
    }

    return new OrganizationUnitSnapshotValue({
      revision: props.revision,
      units: [...latest.values()]
        .sort(
          (left, right) =>
            left.startsOn.localeCompare(right.startsOn) ||
            left.periodId.localeCompare(right.periodId),
        )
        .map((recorded) => OrganizationUnitSnapshotValue.toPeriod(recorded)),
      asOf: CalendarDateValue.restore(props.asOf),
    })
  }

  /** その日に有効な組織単位の期間。開始日を含み、終了日と取り消した期間は含まない。 */
  findActiveOn(
    organizationUnitId: string,
    on: CalendarDate,
  ): OrganizationUnitPeriodValue | undefined {
    return this.units.find(
      (period) =>
        period.organizationUnitId === organizationUnitId &&
        !period.isVoid &&
        new HalfOpenPeriod(period).containsDate(on),
    )
  }

  private static toPeriod(recorded: RecordedPeriod): OrganizationUnitPeriodValue {
    if (!OrganizationUnitPeriodValue.isKind(recorded.kind)) {
      throw new InvalidOrganizationUnitProjectionError()
    }

    return new OrganizationUnitPeriodValue({
      periodId: WorkforceIdValue.restoreOpaque("period", recorded.periodId),
      revision: recorded.revision,
      organizationUnitId: WorkforceIdValue.restoreOpaque(
        "organization_unit",
        recorded.organizationUnitId,
      ),
      code: recorded.code,
      officialName: recorded.officialName,
      kind: recorded.kind,
      parentOrganizationUnitId:
        recorded.parentOrganizationUnitId === null
          ? null
          : WorkforceIdValue.restoreOpaque("organization_unit", recorded.parentOrganizationUnitId),
      startsOn: CalendarDateValue.restore(recorded.startsOn),
      endsOn: recorded.endsOn === null ? null : CalendarDateValue.restore(recorded.endsOn),
      isVoid: recorded.isVoid,
      recordedByActionId: WorkforceIdValue.restoreOpaque(
        "personnel_action",
        recorded.recordedByActionId,
      ),
      recordedAt:
        recorded.recordedAt instanceof Date ? recorded.recordedAt.getTime() : recorded.recordedAt,
    })
  }
}
