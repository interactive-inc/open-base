import { ConflictError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

type Affiliation = Pick<
  AffiliationChangeValue,
  | "id"
  | "person_id"
  | "organization_id"
  | "department_id"
  | "starts_on"
  | "ends_on"
  | "ending"
  | "status"
>

export class CheckAffiliationPeriodsService {
  /**
   * 人物の所属をすべて受け取り、保存する所属と並べて確かめる。兼任はできるが、同じ人物、組織、部署（部署の無い所属
   * どうしを含む）の有効な所属の期間は重ねない。開始日が分からない所属は、始まりの無い期間として比べる。異動の次の所属は、
   * 同じ人物と組織の有効な所属で、この所属の終了日に始まるものに限り、開始日が分からない所属は指せない。取り消す所属は
   * 確かめない。
   */
  checkPersonAffiliations(
    candidate: Affiliation,
    affiliations: readonly Affiliation[],
  ): ConflictError | null {
    if (candidate.status === "voided") {
      return null
    }

    const others = affiliations.filter(
      (other) => other.id !== candidate.id && other.status === "active",
    )

    const overlaps = others.some(
      (other) =>
        other.person_id === candidate.person_id &&
        other.organization_id === candidate.organization_id &&
        other.department_id === candidate.department_id &&
        CheckAffiliationPeriodsService.startsBeforeEnd(other, candidate) &&
        CheckAffiliationPeriodsService.startsBeforeEnd(candidate, other),
    )

    if (overlaps) {
      return new ConflictError("affiliation_overlap")
    }

    const ending = candidate.ending

    if (ending?.type === "transferred") {
      const next = others.find((other) => other.id === ending.next_id)

      if (
        !next ||
        next.person_id !== candidate.person_id ||
        next.organization_id !== candidate.organization_id ||
        next.starts_on !== candidate.ends_on
      ) {
        return new ConflictError("affiliation_transfer_target_invalid")
      }
    }

    return null
  }

  /** 部署を指す所属の期間が、部署が存在した期間に隙間なく含まれるか。開始日が分からない所属は含まれるとみなさない。 */
  isWithinDepartment(
    affiliation: Pick<Affiliation, "starts_on" | "ends_on">,
    departmentPeriods: readonly HalfOpenPeriod[],
  ) {
    return (
      affiliation.starts_on !== null &&
      new HalfOpenPeriod({
        startsOn: affiliation.starts_on,
        endsOn: affiliation.ends_on,
      }).isCoveredBy(departmentPeriods)
    )
  }

  /** 所属が、もう一つの所属が終わる前に始まるか。開始日か、もう一つの終了日が無ければ、始まっているとみなす。 */
  private static startsBeforeEnd(
    affiliation: Pick<Affiliation, "starts_on">,
    other: Pick<Affiliation, "ends_on">,
  ) {
    return (
      affiliation.starts_on === null ||
      other.ends_on === null ||
      affiliation.starts_on < other.ends_on
    )
  }
}
