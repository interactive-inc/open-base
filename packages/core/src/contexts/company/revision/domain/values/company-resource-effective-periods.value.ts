import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"

type CreateProps<Version extends ReferencePeriod> = Readonly<{
  versions: ReadonlyArray<Version>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

type EffectivePeriod<Version extends ReferencePeriod> = Readonly<{
  version: Version
  startsOn: CalendarDate
  endsOn: CalendarDate | null
}>

type Props<Version extends ReferencePeriod> = Readonly<{
  versions: ReadonlyArray<Version>
  periods: ReadonlyArray<EffectivePeriod<Version>>
}>

/**
 * 資源の全ての版から、訂正を除いて有効な版と、その期間を組み立てる。
 *
 * 同じ発効日では最も新しい版を採り、訂正された版と、訂正のための取消を外す。残った版は、次の発効日（取消を含む）で閉じる。
 * 組織単位は一つの記録が一つの期間なので、最も新しい版だけを採る。
 */
export class CompanyResourceEffectivePeriodsValue<Version extends ReferencePeriod> {
  /** 取消を含む有効な版。資源ごとに発効日の順で並ぶ。 */
  readonly versions: ReadonlyArray<Version>
  /** 取消を除いた有効な期間。 */
  readonly periods: ReadonlyArray<EffectivePeriod<Version>>

  private constructor(props: Props<Version>) {
    this.versions = Object.freeze(props.versions)
    this.periods = Object.freeze(props.periods.map((period) => Object.freeze(period)))
    Object.freeze(this)
  }

  static create<Version extends ReferencePeriod>(
    props: CreateProps<Version>,
  ): CompanyResourceEffectivePeriodsValue<Version> {
    const corrections = new Map(
      props.corrections.map((correction) => [
        JSON.stringify([correction.type, correction.id, correction.revision]),
        correction.correctsRevision,
      ]),
    )

    const corrected = new Set<string>()
    const resources = new Map<string, Map<CalendarDate | null, Version>>()

    for (const version of props.versions) {
      const correctsRevision = corrections.get(
        JSON.stringify([version.type, version.id, version.revision]),
      )

      if (correctsRevision !== undefined) {
        corrected.add(JSON.stringify([version.type, version.id, correctsRevision]))
      }

      const identity = JSON.stringify([version.organizationId, version.type, version.id])
      const latest = resources.get(identity) ?? new Map<CalendarDate | null, Version>()
      const slot = version.type === "organization-unit" ? null : version.effectiveFrom
      const previous = latest.get(slot)

      if (previous === undefined || previous.revision < version.revision) {
        latest.set(slot, version)
      }

      resources.set(identity, latest)
    }

    const versions: Version[] = []
    const periods: EffectivePeriod<Version>[] = []

    for (const latest of resources.values()) {
      const effective = [...latest.values()]
        .filter((version) => {
          const revision = JSON.stringify([version.type, version.id, version.revision])

          return (
            !corrected.has(revision) && !(version.state === "void" && corrections.has(revision))
          )
        })
        .toSorted((left, right) => left.effectiveFrom.localeCompare(right.effectiveFrom))

      versions.push(...effective)

      for (const entry of effective.entries()) {
        const version = entry[1]

        if (version.state === "void") {
          continue
        }

        const next = effective[entry[0] + 1]?.effectiveFrom
        const end = version.effectiveTo

        periods.push({
          version,
          startsOn: version.effectiveFrom,
          endsOn: next !== undefined && (end === null || next < end) ? next : end,
        })
      }
    }

    return new CompanyResourceEffectivePeriodsValue({ versions, periods })
  }

  /** ある日に効いている版（取消を含む）。一つの資源の版だけから作ったときに使う。 */
  versionOn(date: string): Version | undefined {
    return this.versions.findLast((version) => version.effectiveFrom <= date)
  }
}
