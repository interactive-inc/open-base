import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

export class CompareCompanyResourcePersistenceService {
  private readonly resourceOrder = [
    "legal-entity",
    "company-profile",
    "person",
    "employee",
    "employment",
    "organization-unit",
    "job",
    "position",
    "grade",
    "grade-assignment",
    "site",
    "workplace",
    "organizational-office",
    "responsibility",
    "authority-scope",
    "collective-body",
    "assignment",
    "reporting-relation",
    "office-assignment",
    "collective-body-membership",
    "responsibility-assignment",
    "organizational-authority",
    "officer",
    "account-employee-link",
    "person-external-account",
    "personnel-action",
  ] as const

  private persistenceRank(resource: ResourceRevisionValue): number {
    const rank = this.resourceOrder.indexOf(resource.type)

    return resource.state === "void" ? -rank : rank
  }

  /** 同一commandの参照元をactive作成時は先、取消時は後に保存する。 */
  compare(left: ResourceRevisionValue, right: ResourceRevisionValue): number {
    const rankDifference = this.persistenceRank(left) - this.persistenceRank(right)

    if (rankDifference !== 0) {
      return rankDifference
    }

    const leftKey = `${left.type}\u0000${left.id}`
    const rightKey = `${right.type}\u0000${right.id}`

    if (leftKey < rightKey) {
      return -1
    }

    if (leftKey > rightKey) {
      return 1
    }

    return 0
  }
}
