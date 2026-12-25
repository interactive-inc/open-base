import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { CompanyConflictError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { LedgerRecordValue } from "@open-base/core/company/personnel/domain/values/ledger-record.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Attributes = LedgerRecordValue["periods"][number]["attributes"]

type AssignmentType = "primary" | "concurrent"

/** 付随する記録が続くために要る雇用か所属。null の項目は問わない。 */
type Support = Readonly<{
  type: "employment" | "assignment"
  id: unknown
  employmentId: unknown
  organizationUnitId: unknown
}>

type Props = Readonly<{
  employeeId: EmployeeId
  records: ReadonlyArray<LedgerRecordValue>
}>

/** 一人の従業員の雇用、所属、責任、上長の関係と、それに付随する記録。発令は、この履歴を次の履歴に置き換える。 */
export class EmployeeHistoryEntity {
  readonly employeeId
  readonly records

  constructor(props: Props) {
    this.employeeId = props.employeeId
    this.records = props.records
    Object.freeze(this)
  }

  /** 台帳に足す版。 */
  get changes(): ReadonlyArray<CompanyResourceDraft> {
    return this.records.flatMap((record) => record.changes)
  }

  /** その日に続いている雇用。`endsOn` は、休職をまたいで雇用が途切れる日。 */
  employmentOn(date: string) {
    for (const record of this.of("employment")) {
      const working = record.periods.filter((period) => EmployeeHistoryEntity.isWorking(period))
      const period = working.find((candidate) => new HalfOpenPeriod(candidate).containsDate(date))

      if (period !== undefined) {
        return {
          record,
          period,
          endsOn: working.reduce(
            (endsOn, candidate) => (candidate.startsOn === endsOn ? candidate.endsOn : endsOn),
            period.endsOn,
          ),
        }
      }
    }

    return null
  }

  /** その日の所属。部署を省くと、その区分の所属をどの部署からでも探す。 */
  assignmentOn(date: string, assignmentType: AssignmentType, organizationUnitId?: string) {
    return this.find(
      "assignment",
      date,
      (attributes) =>
        attributes.assignmentType === EmployeeHistoryEntity.toAssignmentType(assignmentType) &&
        (organizationUnitId === undefined || attributes.organizationUnitId === organizationUnitId),
    )
  }

  /** 所属の、その日の上長。別に登録した関係より、発令が作った関係を先に選ぶ。 */
  managerOn(date: string, assignment: LedgerRecordValue) {
    const organizationUnitId = assignment.periodOn(date)?.attributes.organizationUnitId

    const separate = this.of("reporting-relation").filter(
      (record) =>
        !record.isOwnedByPersonnel &&
        record.periodOn(date)?.attributes.employeeId === this.employeeId &&
        record.periodOn(date)?.attributes.organizationUnitId === organizationUnitId,
    )

    return (
      [...this.reportingOf(assignment), ...separate]
        .map((record) => record.periodOn(date)?.attributes.managerEmployeeId)
        .find((managerEmployeeId) => typeof managerEmployeeId === "string") ?? null
    )
  }

  /** 部署の責任者としての責任のうち、その日に続いているもの。 */
  responsibilityOn(
    date: string,
    props: Readonly<{
      responsibilityIds: ReadonlyArray<unknown>
      authorityScopeIds: ReadonlyArray<unknown>
    }>,
  ) {
    return this.find(
      "responsibility-assignment",
      date,
      (attributes) =>
        this.concerns(attributes) &&
        props.responsibilityIds.includes(attributes.responsibilityId) &&
        props.authorityScopeIds.includes(attributes.authorityScopeId),
    )
  }

  /** 雇用を新しい記録として始める。 */
  hire(
    props: Readonly<{ record: LedgerRecordValue; startsOn: CalendarDate; attributes: Attributes }>,
  ): EmployeeHistoryEntity | CompanyConflictError {
    const isEmployed = this.of("employment")
      .flatMap((record) => record.periods)
      .some(
        (period) =>
          EmployeeHistoryEntity.isWorking(period) &&
          new HalfOpenPeriod(period).overlaps({ startsOn: props.startsOn, endsOn: null }),
      )

    if (isEmployed) {
      return new CompanyConflictError("雇用期間が重複しています", "employment_period_conflict")
    }

    return this.with(
      props.record.write({
        startsOn: props.startsOn,
        endsOn: null,
        attributes: { ...props.attributes, employeeId: this.employeeId },
      }),
    )
  }

  /** 所属を新しい記録として始める。 */
  assign(
    props: Readonly<{
      record: LedgerRecordValue
      startsOn: CalendarDate
      endsOn: CalendarDate | null
      employmentId: string
      organizationUnitId: string
      assignmentType: AssignmentType
      positionTitle: string | null
    }>,
  ): EmployeeHistoryEntity | CompanyConflictError {
    const assignmentType = EmployeeHistoryEntity.toAssignmentType(props.assignmentType)

    const rivals = this.of("assignment").flatMap((record) =>
      record.periods.filter(
        (period) =>
          period.attributes.assignmentType === assignmentType &&
          new HalfOpenPeriod(period).overlaps(props),
      ),
    )

    if (props.assignmentType === "primary" && rivals.length > 0) {
      return new CompanyConflictError("主所属が重複しています", "primary_assignment_conflict")
    }

    if (
      rivals.some((period) => period.attributes.organizationUnitId === props.organizationUnitId)
    ) {
      return new CompanyConflictError(
        "同じ部署の所属期間が重複しています",
        "assignment_period_conflict",
      )
    }

    return this.with(
      props.record.write({
        startsOn: props.startsOn,
        endsOn: props.endsOn,
        attributes: {
          employeeId: this.employeeId,
          employmentId: props.employmentId,
          organizationUnitId: props.organizationUnitId,
          assignmentType,
          positionTitle: props.positionTitle,
        },
      }),
    )
  }

  /** 部署の責任を新しい記録として始める。その部署に所属している間だけ持てる。 */
  assume(
    props: Readonly<{
      record: LedgerRecordValue
      startsOn: CalendarDate
      endsOn: CalendarDate | null
      organizationUnitId: string
      responsibilityId: string
      authorityScopeId: string
    }>,
  ): EmployeeHistoryEntity | CompanyConflictError {
    const assignments = this.of("assignment")
      .flatMap((record) => record.periods)
      .filter((period) => period.attributes.organizationUnitId === props.organizationUnitId)

    if (!new HalfOpenPeriod(props).isCoveredBy(assignments)) {
      return new CompanyConflictError(
        "部署責任者が対象部署に所属していません",
        "assignment_period_conflict",
      )
    }

    if (
      this.of("responsibility-assignment")
        .flatMap((record) => record.periods)
        .some(
          (period) =>
            period.attributes.responsibilityId === props.responsibilityId &&
            period.attributes.authorityScopeId === props.authorityScopeId &&
            this.concerns(period.attributes) &&
            new HalfOpenPeriod(period).overlaps(props),
        )
    ) {
      return new CompanyConflictError(
        "同じ部署の責任期間が重複しています",
        "assignment_period_conflict",
      )
    }

    return this.with(
      props.record.write({
        startsOn: props.startsOn,
        endsOn: props.endsOn,
        attributes: {
          responsibilityId: props.responsibilityId,
          authorityScopeId: props.authorityScopeId,
          holderType: "employee",
          holderId: this.employeeId,
          delegationAllowed: false,
        },
      }),
    )
  }

  /**
   * 所属の上長を決める。発令が作った関係があればその記録を書き換え、無ければ新しい記録に書く。
   * 先に予約した変更は残し、その前の日までを置き換える。
   */
  report(
    props: Readonly<{
      assignment: LedgerRecordValue
      startsOn: CalendarDate
      endsOn: CalendarDate | null
      organizationUnitId: string
      managerEmployeeId: string | null
    }>,
  ): EmployeeHistoryEntity {
    const owned = this.reportingOf(props.assignment)
    const current = owned.find((record) => record.periodOn(props.startsOn) !== undefined)

    const endsOn = [
      props.endsOn,
      current?.periodOn(props.startsOn)?.endsOn ?? null,
      ...owned.flatMap((record) =>
        record.periods
          .filter((period) => props.startsOn < period.startsOn)
          .map((period) => period.startsOn),
      ),
    ]
      .filter((date) => date !== null)
      .toSorted()[0]

    const span = { startsOn: props.startsOn, endsOn: endsOn ?? null }

    if (props.managerEmployeeId === null) {
      return current === undefined ? this : this.with(current.cut(span))
    }

    const record =
      current ??
      owned.at(-1) ??
      new LedgerRecordValue({
        type: "reporting-relation",
        id: EmployeeHistoryEntity.reportingIdOf(props.assignment),
        versions: [],
        periods: [],
      })

    return this.with(
      record.write({
        ...span,
        attributes: {
          employeeId: this.employeeId,
          managerEmployeeId: props.managerEmployeeId,
          organizationUnitId: props.organizationUnitId,
        },
      }),
    )
  }

  /** 記録を足すか、同じ記録を置き換える。 */
  with(...records: ReadonlyArray<LedgerRecordValue>): EmployeeHistoryEntity {
    return new EmployeeHistoryEntity({
      employeeId: this.employeeId,
      records: [
        ...this.records.filter(
          (candidate) =>
            !records.some((record) => record.type === candidate.type && record.id === candidate.id),
        ),
        ...records,
      ],
    })
  }

  /** 雇用を終える。その雇用の所属と、発令が与えた責任も同じ日に終わる。 */
  terminate(
    employment: LedgerRecordValue,
    span: Readonly<{ startsOn: CalendarDate; endsOn: CalendarDate | null }>,
  ): EmployeeHistoryEntity {
    return new EmployeeHistoryEntity({
      employeeId: this.employeeId,
      records: this.records.map((record) => {
        if (record.type === "employment" && record.id === employment.id) {
          return record.write({
            startsOn: span.startsOn,
            endsOn: null,
            attributes: {
              ...record.periods.findLast((period) => period.startsOn < span.startsOn)?.attributes,
              status: "TERMINATED",
            },
          })
        }

        return record.type === "assignment"
          ? record.cutWhere({
              dates: [span.startsOn],
              isLost: (date, attributes) =>
                attributes.employmentId === employment.id && span.startsOn <= date,
            })
          : record.type === "responsibility-assignment" && record.isOwnedByPersonnel
            ? record.cutWhere({
                dates: [span.startsOn, ...(span.endsOn === null ? [] : [span.endsOn])],
                isLost: (date, attributes) =>
                  this.concerns(attributes) && new HalfOpenPeriod(span).containsDate(date),
              })
            : record
      }),
    })
  }

  /** その発令が、この履歴に版を残しているか。 */
  isChangedBy(actionId: string): boolean {
    return this.records.some((record) => record.isChangedBy(actionId))
  }

  /** `actionIds` の発令の前の履歴に戻す。 */
  undo(actionIds: ReadonlyArray<string>): EmployeeHistoryEntity | CompanyConflictError {
    const records: LedgerRecordValue[] = []

    for (const record of this.records) {
      const undone = record.undo(actionIds)

      if (undone instanceof CompanyConflictError) {
        return undone
      }

      records.push(undone)
    }

    return new EmployeeHistoryEntity({ employeeId: this.employeeId, records })
  }

  /**
   * `earlier` のどれかで続いていた雇用や所属が無くなった日から、それに付随する等級、任用、決裁資格、会議体、責任、上長の
   * 関係を外す。前から雇用や所属の無い日にあった記録には触れない。
   */
  releasedSince(earlier: ReadonlyArray<EmployeeHistoryEntity>): EmployeeHistoryEntity {
    const dates = [
      ...new Set([this, ...earlier].flatMap((history) => history.boundaries)),
    ].toSorted()

    return new EmployeeHistoryEntity({
      employeeId: this.employeeId,
      records: this.records.map((record) =>
        record.cutWhere({
          dates,
          isLost: (date, attributes) =>
            this.supportsOf(record, attributes).some(
              (support) =>
                !this.provides(support, date) &&
                earlier.some((history) => history.provides(support, date)),
            ),
        }),
      ),
    })
  }

  private get boundaries(): ReadonlyArray<CalendarDate> {
    return [...this.of("employment"), ...this.of("assignment")]
      .flatMap((record) => record.periods)
      .flatMap((period) =>
        period.endsOn === null ? [period.startsOn] : [period.startsOn, period.endsOn],
      )
  }

  private supportsOf(record: LedgerRecordValue, attributes: Attributes): ReadonlyArray<Support> {
    // 上長や責任者がほかの人に替わった後の期間は、この従業員の雇用に左右されない。
    if (!this.concerns(attributes)) {
      return []
    }

    const employed = {
      type: "employment",
      id: null,
      employmentId: null,
      organizationUnitId: null,
    } as const

    const employment = { ...employed, id: attributes.employmentId }

    switch (record.type) {
      case "grade-assignment":
      case "office-assignment":
        return [employment]
      case "organizational-authority":
        return [
          employment,
          {
            type: "assignment",
            id: null,
            employmentId: attributes.employmentId,
            organizationUnitId:
              attributes.scopeType === "organization-unit" ? attributes.scopeId : null,
          },
        ]
      case "collective-body-membership":
        return [employed]
      case "responsibility-assignment":
        return record.isOwnedByPersonnel ? [] : [employed]
      case "reporting-relation":
        return record.isOwnedByPersonnel && attributes.employeeId === this.employeeId
          ? [
              employed,
              {
                type: "assignment",
                id: this.assignmentFor(record)?.id ?? null,
                employmentId: null,
                organizationUnitId: attributes.organizationUnitId,
              },
            ]
          : [employed]
      default:
        return []
    }
  }

  private provides(support: Support, date: string): boolean {
    return this.of(support.type).some((record) => {
      const period = record.periodOn(date)

      return (
        period !== undefined &&
        EmployeeHistoryEntity.isWorking(period) &&
        (support.id === null || support.id === record.id) &&
        (support.employmentId === null ||
          support.employmentId === period.attributes.employmentId) &&
        (support.organizationUnitId === null ||
          support.organizationUnitId === period.attributes.organizationUnitId)
      )
    })
  }

  /** この従業員が、本人か、上長か、責任者である期間。 */
  private concerns(attributes: Attributes): boolean {
    return [attributes.employeeId, attributes.managerEmployeeId, attributes.holderId].includes(
      this.employeeId,
    )
  }

  private of(type: LedgerRecordValue["type"]): ReadonlyArray<LedgerRecordValue> {
    return this.records.filter((record) => record.type === type)
  }

  private find(
    type: LedgerRecordValue["type"],
    date: string,
    matches: (attributes: Attributes) => boolean,
  ) {
    for (const record of this.of(type)) {
      const period = record.periodOn(date)

      if (period !== undefined && matches(period.attributes)) {
        return { record, period }
      }
    }

    return null
  }

  /**
   * 発令が、この所属の上長として作った関係。一つの部署に主務と兼務を持てるので、部署ではなく所属ごとに分ける。
   * 識別子を所属から決める前の関係は、始まった日にその部署にいた所属のものとする。
   */
  private reportingOf(assignment: LedgerRecordValue): ReadonlyArray<LedgerRecordValue> {
    return this.of("reporting-relation").filter((record) => {
      const first = record.periods[0]

      const owner =
        this.assignmentFor(record) ??
        (first?.attributes.employeeId === this.employeeId
          ? this.of("assignment").find(
              (candidate) =>
                candidate.periodOn(first.startsOn)?.attributes.organizationUnitId ===
                first.attributes.organizationUnitId,
            )
          : undefined)

      return record.isOwnedByPersonnel && owner?.id === assignment.id
    })
  }

  /** 上長の関係の識別子が指す所属。 */
  private assignmentFor(relation: LedgerRecordValue): LedgerRecordValue | undefined {
    return this.of("assignment").find(
      (assignment) => EmployeeHistoryEntity.reportingIdOf(assignment) === relation.id,
    )
  }

  private static reportingIdOf(assignment: LedgerRecordValue): string {
    return CompanyIdValue.derive("reporting-relation", assignment.id)
  }

  private static isWorking(period: LedgerRecordValue["periods"][number]): boolean {
    return period.attributes.status !== "TERMINATED"
  }

  private static toAssignmentType(assignmentType: AssignmentType): "PRIMARY" | "CONCURRENT" {
    return assignmentType === "primary" ? "PRIMARY" : "CONCURRENT"
  }
}
