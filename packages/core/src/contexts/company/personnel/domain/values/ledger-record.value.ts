import { CompanyConflictError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Span = Readonly<{ startsOn: CalendarDate; endsOn: CalendarDate | null }>

type Period = Span & Readonly<{ attributes: ResourceRevisionValue["attributes"] }>

/** 台帳に保存した版と、それを書いた変更。 */
type Version = Readonly<{
  resource: ResourceRevisionValue
  commandId: string
  correctsRevision: number | null
}>

type Props = Readonly<{
  type: ResourceRevisionValue["type"]
  id: string
  /** 保存した全ての版。番号の順に並ぶ。新しい記録なら空。 */
  versions: ReadonlyArray<Version>
  /** 発令の後に持たせる期間。重ならず、開始日の順に並ぶ。 */
  periods: ReadonlyArray<Period>
}>

/**
 * 雇用、所属、上長の関係など、台帳の一つの記録と、発令の後に持たせる期間。
 *
 * 発令は期間を書き換えるだけで、台帳に足す版は最後に今の版との違いから求める。版の並びを直接組み立てると、将来の予約や
 * 訂正の扱いを発令の種類ごとに考えることになるため。
 */
export class LedgerRecordValue {
  /** 発令が台帳に残すコマンド。発令のIDが続く。後ろの形は、入社の版を別に書いていた頃の記録にある。 */
  private static readonly PERSONNEL_COMMAND = /^(?:lifecycle:(.+):0|initial-workforce:(.+))$/

  readonly type
  readonly id
  readonly versions
  readonly periods

  constructor(props: Props) {
    this.type = props.type
    this.id = props.id
    this.versions = props.versions
    this.periods = props.periods
    Object.freeze(this)
  }

  static restore(props: Omit<Props, "periods">): LedgerRecordValue {
    return new LedgerRecordValue({
      ...props,
      periods: LedgerRecordValue.effective(props.versions).periods.map((period) => ({
        startsOn: period.startsOn,
        endsOn: period.endsOn,
        attributes: period.version.resource.attributes,
      })),
    })
  }

  private static effective(versions: Props["versions"]) {
    return CompanyResourceEffectivePeriodsValue.create({
      versions: versions.map((version) => ({ ...version.resource.toProps(), ...version })),
      corrections: versions.flatMap((version) =>
        version.correctsRevision === null
          ? []
          : [{ ...version.resource.toProps(), correctsRevision: version.correctsRevision }],
      ),
    })
  }

  /** 発令が作った記録か。別に登録した上長の関係や責任は、発令で書き換えない。 */
  get isOwnedByPersonnel(): boolean {
    const first = this.versions[0]

    return first === undefined || LedgerRecordValue.PERSONNEL_COMMAND.test(first.commandId)
  }

  periodOn(date: string): Period | undefined {
    return this.periods.find((period) => new HalfOpenPeriod(period).containsDate(date))
  }

  /** 期間を書く。重なる期間は、この期間の分だけ置き換わる。 */
  write(period: Period): LedgerRecordValue {
    return this.withPeriods([...this.cut(period).periods, period])
  }

  /** 期間を外す。前後に残る分は、そのまま続く。 */
  cut(span: Span): LedgerRecordValue {
    return this.withPeriods(
      this.periods.flatMap((period) => {
        if (!new HalfOpenPeriod(period).overlaps(span)) {
          return [period]
        }

        return [
          ...(period.startsOn < span.startsOn ? [{ ...period, endsOn: span.startsOn }] : []),
          ...(span.endsOn !== null && (period.endsOn === null || span.endsOn < period.endsOn)
            ? [{ ...period, startsOn: span.endsOn }]
            : []),
        ]
      }),
    )
  }

  /** 区切りの日ごとに確かめ、条件に合う分だけを外す。日は順に並べ、条件は区切りの間で変わらないものにする。 */
  cutWhere(
    props: Readonly<{
      dates: ReadonlyArray<CalendarDate>
      isLost: (date: CalendarDate, attributes: Period["attributes"]) => boolean
    }>,
  ): LedgerRecordValue {
    return this.withPeriods(
      this.periods.flatMap((period) => {
        const isLost = (date: CalendarDate) => props.isLost(date, period.attributes)

        const starts = [
          period.startsOn,
          ...props.dates.filter(
            (date) => period.startsOn < date && new HalfOpenPeriod(period).containsDate(date),
          ),
        ].filter(
          (date, index, dates) => index === 0 || isLost(date) !== isLost(dates[index - 1] ?? date),
        )

        return starts.flatMap((startsOn, index) =>
          isLost(startsOn)
            ? []
            : [{ ...period, startsOn, endsOn: starts[index + 1] ?? period.endsOn }],
        )
      }),
    )
  }

  /** その発令が、この記録に版を残しているか。 */
  isChangedBy(actionId: string): boolean {
    return this.versions.some((version) => LedgerRecordValue.actionOf(version) === actionId)
  }

  private static actionOf(version: Version): string | undefined {
    const matched = LedgerRecordValue.PERSONNEL_COMMAND.exec(version.commandId)

    return matched?.[1] ?? matched?.[2]
  }

  /** 発令が書いた版を外し、最も早い版の前の期間に戻す。後から別の変更を受けた記録は戻せない。 */
  undo(actionIds: ReadonlyArray<string>): LedgerRecordValue | CompanyConflictError {
    const written = this.versions.map((version) =>
      actionIds.some((actionId) => actionId === LedgerRecordValue.actionOf(version)),
    )

    const first = written.indexOf(true)

    if (first === -1) {
      return this
    }

    if (written.includes(false, first)) {
      return new CompanyConflictError(
        "訂正対象の期間は後続の変更で更新されています",
        "personnel_action_stale",
      )
    }

    return this.withPeriods(
      LedgerRecordValue.restore({
        type: this.type,
        id: this.id,
        versions: this.versions.slice(0, first),
      }).periods,
    )
  }

  /**
   * 台帳に足す版。発効日と新しい開始日のそれぞれで、その日の版が持たせたい期間を表していなければ書き直す。
   * 期間の無い日に有効な版が始まっていれば取り消す。
   */
  get changes(): ReadonlyArray<CompanyResourceDraft> {
    const saved = LedgerRecordValue.effective(this.versions).versions

    const dates = [
      ...new Set([
        ...saved.map((version) => version.effectiveFrom),
        ...this.periods.map((period) => period.startsOn),
      ]),
    ].toSorted()

    const drafts: CompanyResourceDraft[] = []

    for (const entry of dates.entries()) {
      const current = saved.find((version) => version.effectiveFrom === entry[1])
      const period = this.periodOn(entry[1])
      const next = dates[entry[0] + 1] ?? null

      if (
        period === undefined
          ? current?.state !== "active"
          : current?.state === "active" &&
            LedgerRecordValue.earlier(current.effectiveTo, next) ===
              LedgerRecordValue.earlier(period.endsOn, next) &&
            LedgerRecordValue.isSame(current.resource.attributes, period.attributes)
      ) {
        continue
      }

      drafts.push({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: this.type,
        id: this.id,
        revision: this.versions.length + drafts.length + 1,
        state: period === undefined ? "void" : "active",
        effectiveFrom: entry[1],
        effectiveTo: period?.endsOn ?? null,
        attributes: period?.attributes ?? current?.resource.attributes ?? {},
      })
    }

    return drafts
  }

  private withPeriods(periods: Props["periods"]): LedgerRecordValue {
    return new LedgerRecordValue({
      ...this,
      periods: periods.toSorted((left, right) => left.startsOn.localeCompare(right.startsOn)),
    })
  }

  private static earlier(left: CalendarDate | null, right: CalendarDate | null) {
    return left === null || (right !== null && right < left) ? right : left
  }

  private static isSame(left: Period["attributes"], right: Period["attributes"]): boolean {
    return (
      Object.keys(left).length === Object.keys(right).length &&
      Object.keys(left).every((key) => left[key] === right[key])
    )
  }
}
