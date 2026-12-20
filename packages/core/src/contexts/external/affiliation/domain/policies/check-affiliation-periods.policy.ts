import { periodsOverlap, type HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import { periodsContainPeriod } from "@open-base/core/lib/period/periods-contain-period"
import type { AffiliationCommand } from "@open-base/core/external/affiliation/domain/affiliation-command"

export type AffiliationPeriodFailure =
  | "affiliation_overlap"
  | "affiliation_transfer_target_invalid"
  | "affiliation_department_period_uncovered"

type Affiliation = Pick<
  AffiliationCommand,
  | "id"
  | "person_id"
  | "organization_id"
  | "department_id"
  | "starts_on"
  | "ends_on"
  | "ending"
  | "status"
>

const halfOpen = (affiliation: Pick<Affiliation, "starts_on" | "ends_on">): HalfOpenPeriod => ({
  startsOn: affiliation.starts_on,
  endsOn: affiliation.ends_on,
})

/**
 * 人物の所属をすべて受け取り、保存する所属と並べて確かめる。兼任はできるが、同じ人物、組織、部署（部署の無い所属
 * どうしを含む）の有効な所属の期間は重ねない。異動の次の所属は、同じ人物と組織の有効な所属で、この所属の終了日に
 * 始まるものに限る。取り消す所属は確かめない。
 */
export function checkPersonAffiliations(
  candidate: Affiliation,
  affiliations: readonly Affiliation[],
): AffiliationPeriodFailure | null {
  if (candidate.status === "voided") return null
  const others = affiliations.filter(
    (other) => other.id !== candidate.id && other.status === "active",
  )
  const overlaps = others.some(
    (other) =>
      other.person_id === candidate.person_id &&
      other.organization_id === candidate.organization_id &&
      other.department_id === candidate.department_id &&
      periodsOverlap(halfOpen(other), halfOpen(candidate)),
  )
  if (overlaps) return "affiliation_overlap"
  const { ending } = candidate
  if (ending?.type === "transferred") {
    const next = others.find((other) => other.id === ending.next_id)
    if (
      !next ||
      next.person_id !== candidate.person_id ||
      next.organization_id !== candidate.organization_id ||
      next.starts_on !== candidate.ends_on
    )
      return "affiliation_transfer_target_invalid"
  }
  return null
}

/** 部署を指す所属の期間が、部署が存在した期間に隙間なく含まれるか。 */
export function isWithinDepartment(
  affiliation: Pick<Affiliation, "starts_on" | "ends_on">,
  departmentPeriods: readonly HalfOpenPeriod[],
) {
  return periodsContainPeriod(departmentPeriods, halfOpen(affiliation))
}
