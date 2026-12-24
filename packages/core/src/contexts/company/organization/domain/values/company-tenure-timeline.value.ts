import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type CreateProps = Readonly<{
  history: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

type Tenure = Readonly<{
  resourceId: string
  seat: string
  startsOn: string
  endsOn: string | null
}>

type Props = Readonly<{ tenures: ReadonlyArray<Tenure> }>

/** 役職の就任、合議体の構成員、責任の割当、主務の配属を、同じ席ごとの任期として全ての版から組み立てる。 */
export class CompanyTenureTimelineValue {
  private readonly tenures: ReadonlyArray<Tenure>

  private constructor(props: Props) {
    this.tenures = Object.freeze(props.tenures.map((tenure) => Object.freeze(tenure)))
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyTenureTimelineValue {
    const effective = CompanyResourceEffectivePeriodsValue.create({
      versions: props.history,
      corrections: props.corrections,
    })

    const tenures = effective.periods.flatMap((period) => {
      const seat = CompanyTenureTimelineValue.seatOf(period.version)

      return seat === null
        ? []
        : [
            {
              resourceId: period.version.id,
              seat,
              startsOn: period.startsOn,
              endsOn: period.endsOn,
            },
          ]
    })

    return new CompanyTenureTimelineValue({ tenures })
  }

  /** 二つの記録の任期を重ねられない席。席を持たない種別は null。 */
  private static seatOf(resource: ResourceRevisionValue): string | null {
    if (resource.type === "office-assignment") {
      return JSON.stringify([resource.type, resource.readText("organizationalOfficeId")])
    }

    if (resource.type === "collective-body-membership") {
      return JSON.stringify([
        resource.type,
        resource.readText("collectiveBodyId"),
        resource.readText("employeeId"),
      ])
    }

    if (resource.type === "responsibility-assignment") {
      return JSON.stringify([
        resource.type,
        resource.readText("responsibilityId"),
        resource.readText("holderType"),
        resource.readText("holderId"),
        resource.readNullableText("authorityScopeId"),
      ])
    }

    if (resource.type === "assignment" && resource.readText("assignmentType") === "PRIMARY") {
      return JSON.stringify([resource.type, resource.readText("employeeId")])
    }

    return null
  }

  /** 変更の前には無かった重なりが、同じ席の二つの記録の間にできるか判定する。前からある重なりは数えない。 */
  hasNewOverlap(previous: CompanyTenureTimelineValue): boolean {
    const seats = new Map<string, Tenure[]>()

    for (const tenure of this.tenures) {
      const tenures = seats.get(tenure.seat) ?? []

      tenures.push(tenure)
      seats.set(tenure.seat, tenures)
    }

    return [...seats.values()].some((tenures) =>
      tenures.some((tenure, index) =>
        tenures
          .slice(index + 1)
          .some(
            (other) =>
              other.resourceId !== tenure.resourceId &&
              new HalfOpenPeriod(tenure).overlaps(other) &&
              !previous.hasShared(tenure, other),
          ),
      ),
    )
  }

  /** 二つの任期が共有する期間を、どちらの記録も既に占めていたか判定する。 */
  private hasShared(tenure: Tenure, other: Tenure): boolean {
    const ends = [tenure.endsOn, other.endsOn].filter((date) => date !== null).toSorted()

    const shared = new HalfOpenPeriod({
      startsOn: tenure.startsOn < other.startsOn ? other.startsOn : tenure.startsOn,
      endsOn: ends[0] ?? null,
    })

    return [tenure, other].every((holder) =>
      shared.isCoveredBy(
        this.tenures.filter(
          (candidate) =>
            candidate.resourceId === holder.resourceId && candidate.seat === holder.seat,
        ),
      ),
    )
  }
}
