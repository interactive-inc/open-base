import { authorityProjection } from "@open-base/core/company/organization/lib/authority-projection"
import type { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrganizationalAuthorityCandidate,
  OrganizationalAuthorityProjection,
  OrganizationalAuthorityResolution,
} from "@open-base/core/company/organization/domain/values/organizational-authority.value"
import { resolveOrganizationalAuthorityCriterion } from "@open-base/core/company/organization/lib/authority-candidates"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/lib/workforce-schedule"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class ResolveOrganizationalAuthorityService {
  /** Companyの固定済みWorkforce projectionだけから組織上の判断候補を解決する。 */
  resolve(
    projection: OrganizationalAuthorityProjection,
  ): OrganizationalAuthorityResolution | OrganizationalAuthorityError {
    const projectionError =
      authorityProjection.validateOrganizationalAuthorityProjection(projection)

    if (projectionError !== null) {
      return projectionError
    }

    const statesByEmployee = new Map(projection.states.map((state) => [state.employeeId, state]))
    const linksByEmployee = new Map<EmployeeId, AccountEmployeeLink>()

    for (const link of projection.accountLinks) {
      linksByEmployee.set(link.employeeId, link)
    }

    const candidates: OrganizationalAuthorityCandidate[] = []

    for (const entry of projection.criteria.entries()) {
      for (const candidate of resolveOrganizationalAuthorityCriterion({
        criterion: entry[1],
        statesByEmployee,
        managementRelations: projection.managementRelations,
        subjectEmployeeId: projection.subjectEmployeeId,
        asOf: projection.snapshot.asOf,
      })) {
        if (candidate.employeeId === projection.subjectEmployeeId) {
          continue
        }

        const state = statesByEmployee.get(candidate.employeeId)
        const link = linksByEmployee.get(candidate.employeeId)

        if (
          state === undefined ||
          !authorityProjection.isOrganizationalAuthorityStateEligible(state) ||
          link === undefined
        ) {
          continue
        }

        candidates.push({
          employeeId: candidate.employeeId,
          accountId: link.accountId,
          qualification: { criterionIndex: entry[0], evidence: candidate.evidence },
        })
      }
    }

    return { snapshot: projection.snapshot, candidates }
  }
}
