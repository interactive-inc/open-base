import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyLedgerVersionValue } from "@open-base/core/company/revision/domain/values/company-ledger-version.value"
import { CompanyResourceClaimsValue } from "@open-base/core/company/revision/domain/values/company-resource-claims.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Props = Readonly<{
  versions: ReadonlyArray<CompanyLedgerVersionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

type Entry = Readonly<{
  /** 種別と識別子。 */
  resource: string
  period: HalfOpenPeriod
  claims: CompanyResourceClaimsValue
}>

type Requirement = CompanyResourceClaimsValue["requirements"][number]

/** 台帳から切り出した記録の、ある時点の姿。版と訂正から有効な期間を組み立て、求めと与えを突き合わせる。 */
export class CompanyLedgerSliceValue {
  readonly entries: ReadonlyArray<Entry>
  /** 取り消していない記録と、それが指す取り消した記録の組。 */
  readonly stranded: ReadonlySet<string>
  private readonly provided: ReadonlyMap<string, ReadonlyArray<HalfOpenPeriod>>
  private readonly parents: ReadonlyMap<string, ReadonlyArray<Entry>>

  constructor(props: Props) {
    const scopeUnits = new Map(
      props.versions.flatMap((version) =>
        version.type === "authority-scope" && version.readText("scopeType") === "organization-unit"
          ? [[version.id, version.readText("scopeId") ?? ""] as const]
          : [],
      ),
    )

    this.entries = CompanyResourceEffectivePeriodsValue.create(props).periods.map((period) => ({
      resource: CompanyLedgerSliceValue.resourceOf(period.version),
      period: new HalfOpenPeriod(period),
      claims: new CompanyResourceClaimsValue({ version: period.version, scopeUnits }),
    }))

    const provided = new Map<string, HalfOpenPeriod[]>()
    const parents = new Map<string, Entry[]>()

    for (const entry of this.entries) {
      for (const item of entry.claims.provided) {
        provided.set(item.key, [...(provided.get(item.key) ?? []), entry.period])
      }

      if (entry.claims.edge !== null) {
        const child = entry.claims.edge.child

        parents.set(child, [...(parents.get(child) ?? []), entry])
      }
    }

    const heads = new Map<string, CompanyLedgerVersionValue>()

    for (const version of props.versions.toSorted(
      (left, right) => left.revision - right.revision,
    )) {
      heads.set(CompanyLedgerSliceValue.resourceOf(version), version)
    }

    this.stranded = new Set(
      [...heads.values()]
        .filter((head) => head.state === "active")
        .flatMap((head) =>
          new CompanyResourceClaimsValue({ version: head, scopeUnits }).held.flatMap((held) => {
            const target = heads.get(CompanyLedgerSliceValue.resourceOf(held))

            // 訂正のための取り消しは、その版だけを外す。記録は残るので、期間で確かめる。
            return target === undefined ||
              target.state === "active" ||
              props.corrections.some(
                (correction) =>
                  correction.type === target.type &&
                  correction.id === target.id &&
                  correction.revision === target.revision,
              )
              ? []
              : [JSON.stringify([head.type, head.id, target.type, target.id])]
          }),
        ),
    )

    this.provided = provided
    this.parents = parents
    Object.freeze(this)
  }

  static resourceOf(resource: Pick<CompanyLedgerVersionValue, "type" | "id">): string {
    return JSON.stringify([resource.type, resource.id])
  }

  /** 期間の全てで与えられているか。 */
  provides(key: string, period: HalfOpenPeriod): boolean {
    return period.isCoveredBy(this.provided.get(key) ?? [])
  }

  /** 求めが、決めた長さだけ満たされているか。 */
  satisfies(requirement: Requirement, period: HalfOpenPeriod): boolean {
    const startsOn = (this.provided.get(requirement.key) ?? [])
      .map((provided) => provided.startsOn)
      .toSorted()[0]

    if (startsOn === undefined) {
      return false
    }

    if (
      requirement.extent === "once" ||
      (requirement.extent === "sinceRecorded" &&
        period.endsOn !== null &&
        period.endsOn <= startsOn)
    ) {
      return true
    }

    return this.provides(
      requirement.key,
      requirement.extent === "sinceRecorded" && period.startsOn < startsOn
        ? new HalfOpenPeriod({ startsOn, endsOn: period.endsOn })
        : period,
    )
  }

  /** この記録の同じ求めが、この期間の全てで満たされないままだったか。 */
  hasGap(resource: string, key: string, period: HalfOpenPeriod): boolean {
    return this.entries.some(
      (entry) =>
        entry.resource === resource &&
        entry.period.contains(period) &&
        entry.claims.requirements.some(
          (requirement) => requirement.key === key && !this.satisfies(requirement, entry.period),
        ),
    )
  }

  /** この記録が求めを持ち、その全ての期間で満たされていたか。 */
  isMet(resource: string, key: string): boolean {
    const met = this.entries
      .filter((entry) => entry.resource === resource)
      .flatMap((entry) =>
        entry.claims.requirements
          .filter((requirement) => requirement.key === key)
          .map((requirement) => this.satisfies(requirement, entry.period)),
      )

    return met.length > 0 && met.every((satisfied) => satisfied)
  }

  /** 二つの記録が、この期間の全てで同じものを占めているか。 */
  hasSharedSeat(seat: string, resources: ReadonlyArray<string>, period: HalfOpenPeriod): boolean {
    return resources.every((resource) =>
      period.isCoveredBy(
        this.entries
          .filter((entry) => entry.resource === resource && entry.claims.seats.includes(seat))
          .map((entry) => entry.period),
      ),
    )
  }

  /** ある日に、親をたどって自分へ戻るか。 */
  isOwnAncestor(id: string, date: string): boolean {
    const visited = new Set<string>()
    const pending = [id]

    for (const child of pending) {
      for (const entry of this.parents.get(child) ?? []) {
        const parent = entry.claims.edge?.parent

        if (parent === undefined || !entry.period.containsDate(date)) {
          continue
        }

        if (parent === id) {
          return true
        }

        if (!visited.has(parent)) {
          visited.add(parent)
          pending.push(parent)
        }
      }
    }

    return false
  }
}
