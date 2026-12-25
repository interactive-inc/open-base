import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyLedgerSliceValue } from "@open-base/core/company/revision/domain/values/company-ledger-slice.value"
import type { CompanyLedgerVersionValue } from "@open-base/core/company/revision/domain/values/company-ledger-version.value"
import { CompanyResourceClaimsValue } from "@open-base/core/company/revision/domain/values/company-resource-claims.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Props = Readonly<{
  change: CompanyChangeValue
  /** 変更の周りにある保存済みの版。 */
  versions: ReadonlyArray<CompanyLedgerVersionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

type Lookup = CompanyResourceClaimsValue["rivals"][number]

/**
 * 変更が触れた記録と、その参照先と、それを指す記録だけを見て、変更の後も台帳が整合するかを確かめる。
 *
 * 変更の前と後を比べ、新しくできた食い違いだけを断る。前からある食い違いを理由にすると、取り込んだ古い記録が
 * 一つあるだけで、関わりの無い変更まで止まる。
 */
export class CompanyChangeConsistencyValue {
  private readonly change
  private readonly versions
  private readonly touched: ReadonlySet<string>
  private readonly before: CompanyLedgerSliceValue
  private readonly after: CompanyLedgerSliceValue

  constructor(props: Props) {
    this.change = props.change
    this.versions = props.versions

    this.touched = new Set(
      props.change.resources.map((resource) => CompanyLedgerSliceValue.resourceOf(resource)),
    )

    this.before = new CompanyLedgerSliceValue(props)

    this.after = new CompanyLedgerSliceValue({
      versions: [...props.versions, ...props.change.resources],
      corrections: [...props.corrections, ...props.change.corrections],
    })

    Object.freeze(this)
  }

  /** 触れた記録の参照先と、同じ席を占める記録の探し方。 */
  get surroundings(): ReadonlyArray<Lookup> {
    return [...this.before.entries, ...this.after.entries]
      .filter((entry) => this.touched.has(entry.resource))
      .flatMap((entry) => [
        ...entry.claims.rivals,
        ...entry.claims.requirements.map((requirement) => requirement.lookup),
        ...entry.claims.held.map((held) => ({
          type: held.type,
          attribute: null,
          values: [held.id],
        })),
      ])
  }

  /** 新しく結ぶ関係の上長。ここから上へたどって輪を探す。 */
  get managers(): ReadonlyArray<string> {
    return this.change.resources.flatMap((resource) => {
      const managerEmployeeId = resource.readText("managerEmployeeId")

      return managerEmployeeId === null ? [] : [managerEmployeeId]
    })
  }

  /** 縮めた記録や取り消した記録を指していて、置き去りになるかもしれない記録の探し方。 */
  get dependents(): ReadonlyArray<Lookup> {
    return [
      ...this.change.resources
        .filter((resource) => resource.state === "void")
        .flatMap((resource) => CompanyResourceClaimsValue.holdersOf(resource.type, resource.id)),
      ...this.lost.flatMap((item) => CompanyResourceClaimsValue.dependentsOf(item.kind, item.id)),
      ...(this.lost.some((item) => item.kind === "assigned")
        ? [{ type: "authority-scope" as const, attribute: null, values: null }]
        : []),
    ]
  }

  /** 最初に見つかった食い違い。 */
  get violation(): CompanyResourceValidationError | null {
    return (
      this.ownerViolation ??
      this.withdrawalViolation ??
      this.referenceViolation ??
      this.seatViolation ??
      this.cycleViolation
    )
  }

  /** 前は与えていたのに、変更の後は与えなくなったもの。 */
  private get lost() {
    return this.before.entries
      .filter((entry) => this.touched.has(entry.resource))
      .flatMap((entry) =>
        entry.claims.provided.filter((item) => !this.after.provides(item.key, entry.period)),
      )
  }

  private get ownerViolation(): CompanyResourceValidationError | null {
    const versions = [...this.versions, ...this.change.resources]
    const scopeUnits = new Map<string, string>()

    for (const resource of this.change.resources) {
      const claims = new CompanyResourceClaimsValue({ version: resource, scopeUnits })

      if (!claims.hasValidParent) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      const previous = versions.find(
        (version) =>
          version.type === resource.type &&
          version.id === resource.id &&
          version.revision === resource.revision - 1,
      )

      if (previous !== undefined && !claims.hasSameOwnerAs(previous)) {
        return new CompanyResourceValidationError("owner_changed")
      }

      if (previous !== undefined && this.reopensOfficerTerm(previous, resource)) {
        return new CompanyResourceValidationError("invalid_officer_term")
      }

      if (
        versions.some(
          (version) =>
            version.type === resource.type &&
            version.id !== resource.id &&
            new CompanyResourceClaimsValue({ version, scopeUnits }).exclusives.some((exclusive) =>
              claims.exclusives.includes(exclusive),
            ),
        )
      ) {
        return new CompanyResourceValidationError("account_link_in_use")
      }
    }

    return null
  }

  /** 退任を取り消せるのは訂正だけにする。続けて就く任期は別の記録にする。 */
  private reopensOfficerTerm(
    previous: CompanyLedgerVersionValue,
    resource: CompanyLedgerVersionValue,
  ): boolean {
    return (
      resource.type === "officer" &&
      resource.state === "active" &&
      previous.readText("endedOn") !== null &&
      resource.readText("endedOn") === null &&
      !this.change.corrections.some(
        (correction) =>
          correction.type === resource.type &&
          correction.id === resource.id &&
          correction.revision === resource.revision,
      )
    )
  }

  /** 人物、従業員、雇用は、指す記録を先に取り消してから取り消す。取り消した後は、過去の期間でも指せない。 */
  private get withdrawalViolation(): CompanyResourceValidationError | null {
    return [...this.after.stranded].some((pair) => !this.before.stranded.has(pair))
      ? new CompanyResourceValidationError("reference_not_covered")
      : null
  }

  private get referenceViolation(): CompanyResourceValidationError | null {
    const lost = new Set(this.lost.map((item) => item.key))

    for (const entry of this.after.entries) {
      const isTouched = this.touched.has(entry.resource)

      for (const requirement of entry.claims.requirements) {
        if (
          (requirement.extent === "kept"
            ? this.before.isMet(entry.resource, requirement.key)
            : isTouched || lost.has(requirement.key)) &&
          !this.after.satisfies(requirement, entry.period) &&
          !this.before.hasGap(entry.resource, requirement.key, entry.period)
        ) {
          return new CompanyResourceValidationError(requirement.refusal)
        }
      }
    }

    return null
  }

  private get seatViolation(): CompanyResourceValidationError | null {
    const seats = new Map<string, Array<(typeof this.after.entries)[number]>>()

    for (const entry of this.after.entries) {
      for (const seat of entry.claims.seats) {
        seats.set(seat, [...(seats.get(seat) ?? []), entry])
      }
    }

    for (const holders of seats) {
      for (const entry of holders[1].filter((holder) => this.touched.has(holder.resource))) {
        for (const other of holders[1]) {
          if (other.resource === entry.resource || !entry.period.overlaps(other.period)) {
            continue
          }

          const ends = [entry.period.endsOn, other.period.endsOn].filter((date) => date !== null)

          const shared = new HalfOpenPeriod({
            startsOn:
              entry.period.startsOn < other.period.startsOn
                ? other.period.startsOn
                : entry.period.startsOn,
            endsOn: ends.toSorted()[0] ?? null,
          })

          if (!this.before.hasSharedSeat(holders[0], [entry.resource, other.resource], shared)) {
            return new CompanyResourceValidationError("period_overlap")
          }
        }
      }
    }

    return null
  }

  private get cycleViolation(): CompanyResourceValidationError | null {
    const dates = [...new Set(this.after.entries.map((entry) => entry.period.startsOn))]

    for (const entry of this.after.entries) {
      const child = entry.claims.edge?.child

      if (child === undefined || !this.touched.has(entry.resource)) {
        continue
      }

      if (
        dates.some(
          (date) =>
            entry.period.containsDate(date) &&
            this.after.isOwnAncestor(child, date) &&
            !this.before.isOwnAncestor(child, date),
        )
      ) {
        return new CompanyResourceValidationError("hierarchy_cycle")
      }
    }

    return null
  }
}
