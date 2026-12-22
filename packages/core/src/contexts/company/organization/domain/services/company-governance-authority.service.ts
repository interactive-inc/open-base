import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

export type CompanyGovernanceScope =
  | Readonly<{
      scopeType: "organization-unit" | "legal-entity" | "site" | "workplace"
      scopeId: string
    }>
  | Readonly<{ scopeType: "region"; regionCode: string }>
  | Readonly<{ scopeType: "amount"; currencyCode: string; amount: number }>

export type CompanyGovernanceAuthorityCriterion = Readonly<{
  responsibilityCode: string
  scope: CompanyGovernanceScope | null
}>

type CompanyCollectiveDecisionSnapshot = Readonly<{
  collectiveBodyId: string
  votingMemberCount: number
  quorumRequired: number
  approvalRequired: number
  decisionRule: "unanimity" | "majority" | "qualified-majority"
}>

export type CompanyGovernanceAuthorityQualification = Readonly<{
  criterionIndex: number
  responsibilityId: string
  responsibilityRevision: number
  assignmentId: string
  assignmentRevision: number
  holderType: "employee" | "organizational-office" | "collective-body"
  holderId: string
  authorityScopeId: string | null
  authorityScopeRevision: number | null
  delegationAllowed: boolean
  employmentId: string
  employmentRevision: number
  accountEmployeeLinkId: string
  accountEmployeeLinkRevision: number
  collectiveDecision: CompanyCollectiveDecisionSnapshot | null
}>

export type CompanyGovernanceAuthorityCandidate = Readonly<{
  employeeId: string
  accountId: string
  qualifications: ReadonlyArray<CompanyGovernanceAuthorityQualification>
}>

type CompanyGovernanceAuthorityExclusion = Readonly<{
  employeeId: string
  accountId: string
  reason: "subject"
}>

export type CompanyGovernanceAuthorityResolution = Readonly<{
  snapshot: Readonly<{
    schemaVersion: 1
    source: "company-resource"
    asOf: CalendarDate
    organizationRevision: number
  }>
  candidates: ReadonlyArray<CompanyGovernanceAuthorityCandidate>
  exclusions: ReadonlyArray<CompanyGovernanceAuthorityExclusion>
}>

type CompanyGovernanceAuthorityProjection = Readonly<{
  asOf: CalendarDate
  organizationRevision: number
  subjectEmployeeId: string | null
  criteria: ReadonlyArray<CompanyGovernanceAuthorityCriterion>
  resources: ReadonlyArray<ResourceRevisionValue>
  activeAccountIds: ReadonlySet<string>
}>

type CandidateAccumulator = {
  employeeId: string
  accountId: string
  qualifications: CompanyGovernanceAuthorityQualification[]
}

export class CompanyGovernanceAuthorityService {
  /** Company v1の責務・scope・Office・合議体を同一時点で解決し、Account候補を返す。 */
  resolve(
    projection: CompanyGovernanceAuthorityProjection,
  ): CompanyGovernanceAuthorityResolution | CompanyGovernanceAuthorityError {
    if (
      !Number.isSafeInteger(projection.organizationRevision) ||
      projection.organizationRevision < 0 ||
      projection.criteria.length < 1
    ) {
      return this.error("governance_authority_snapshot_invalid")
    }

    const resources = new Map<string, ResourceRevisionValue>()

    for (const resource of projection.resources) {
      const key = this.resourceKey(resource.type, resource.id)

      if (
        resources.has(key) ||
        !resource.contains(projection.asOf) ||
        resource.state !== "active"
      ) {
        return this.error("governance_authority_resource_ambiguous")
      }

      resources.set(key, resource)
    }

    const accountLinks = projection.resources.filter(
      (resource) => resource.type === "account-employee-link",
    )

    const linksByEmployee = new Map<string, ResourceRevisionValue>()
    const linkedAccountIds = new Set<string>()

    for (const link of accountLinks) {
      const employeeId = this.text(link, "employeeId")
      const accountId = this.text(link, "accountId")

      if (
        employeeId === null ||
        accountId === null ||
        linksByEmployee.has(employeeId) ||
        linkedAccountIds.has(accountId)
      ) {
        return this.error("governance_authority_account_link_ambiguous")
      }

      linksByEmployee.set(employeeId, link)
      linkedAccountIds.add(accountId)
    }

    const responsibilitiesByCode = new Map<string, ResourceRevisionValue>()

    for (const responsibility of projection.resources.filter(
      (resource) => resource.type === "responsibility",
    )) {
      const code = this.text(responsibility, "code")

      if (code === null || responsibilitiesByCode.has(code)) {
        return this.error("governance_authority_resource_ambiguous")
      }

      responsibilitiesByCode.set(code, responsibility)
    }

    const candidates = new Map<string, CandidateAccumulator>()

    for (const entry of projection.criteria.entries()) {
      const responsibility = responsibilitiesByCode.get(entry[1].responsibilityCode)

      if (responsibility === undefined) {
        return this.error("governance_authority_reference_missing")
      }

      const assignments = projection.resources.filter(
        (resource) =>
          resource.type === "responsibility-assignment" &&
          this.text(resource, "responsibilityId") === responsibility.id,
      )

      for (const assignment of assignments) {
        const resolvedScope = this.resolveScope(assignment, entry[1].scope, resources)

        if (resolvedScope instanceof CompanyGovernanceAuthorityError) {
          return resolvedScope
        }

        if (!resolvedScope.matched) {
          continue
        }

        const holders = this.expandHolders(assignment, projection.resources, resources)

        if (holders instanceof CompanyGovernanceAuthorityError) {
          return holders
        }

        for (const holder of holders) {
          if (holder.employeeId === projection.subjectEmployeeId) {
            continue
          }

          const employment = this.findEligibleEmployment(
            holder.employeeId,
            projection.resources,
            resources,
          )

          if (employment instanceof CompanyGovernanceAuthorityError) {
            return employment
          }

          if (employment === null) {
            continue
          }

          const link = linksByEmployee.get(holder.employeeId)
          const accountId = link === undefined ? null : this.text(link, "accountId")

          if (
            link === undefined ||
            accountId === null ||
            !projection.activeAccountIds.has(accountId)
          ) {
            continue
          }

          const current = candidates.get(accountId) ?? {
            employeeId: holder.employeeId,
            accountId,
            qualifications: [],
          }

          if (current.employeeId !== holder.employeeId) {
            return this.error("governance_authority_account_link_ambiguous")
          }

          current.qualifications.push({
            criterionIndex: entry[0],
            responsibilityId: responsibility.id,
            responsibilityRevision: responsibility.revision,
            assignmentId: assignment.id,
            assignmentRevision: assignment.revision,
            holderType: holder.holderType,
            holderId: holder.holderId,
            authorityScopeId: resolvedScope.resource?.id ?? null,
            authorityScopeRevision: resolvedScope.resource?.revision ?? null,
            delegationAllowed: this.boolean(assignment, "delegationAllowed") ?? false,
            employmentId: employment.id,
            employmentRevision: employment.revision,
            accountEmployeeLinkId: link.id,
            accountEmployeeLinkRevision: link.revision,
            collectiveDecision: holder.collectiveDecision,
          })

          candidates.set(accountId, current)
        }
      }
    }

    const exclusions: CompanyGovernanceAuthorityExclusion[] = []

    if (projection.subjectEmployeeId !== null) {
      const link = linksByEmployee.get(projection.subjectEmployeeId)
      const accountId = link === undefined ? null : this.text(link, "accountId")

      if (accountId !== null && projection.activeAccountIds.has(accountId)) {
        exclusions.push({ employeeId: projection.subjectEmployeeId, accountId, reason: "subject" })
      }
    }

    return {
      snapshot: {
        schemaVersion: 1,
        source: "company-resource",
        asOf: projection.asOf,
        organizationRevision: projection.organizationRevision,
      },
      candidates: [...candidates.values()]
        .toSorted((left, right) => this.compare(left.accountId, right.accountId))
        .map((candidate) => ({
          employeeId: candidate.employeeId,
          accountId: candidate.accountId,
          qualifications: candidate.qualifications.toSorted(
            (left, right) =>
              left.criterionIndex - right.criterionIndex ||
              this.compare(left.assignmentId, right.assignmentId),
          ),
        })),
      exclusions,
    }
  }

  private resolveScope(
    assignment: ResourceRevisionValue,
    criterion: CompanyGovernanceScope | null,
    resources: ReadonlyMap<string, ResourceRevisionValue>,
  ):
    | Readonly<{ matched: boolean; resource: ResourceRevisionValue | null }>
    | CompanyGovernanceAuthorityError {
    const scopeId = this.nullableText(assignment, "authorityScopeId")

    if (scopeId === undefined) {
      return this.error("governance_authority_reference_missing")
    }

    if (scopeId === null) {
      return { matched: true, resource: null }
    }

    const scope = resources.get(this.resourceKey("authority-scope", scopeId))

    if (scope === undefined) {
      return this.error("governance_authority_reference_missing")
    }

    if (criterion === null) {
      return { matched: false, resource: scope }
    }

    const scopeType = this.text(scope, "scopeType")

    if (scopeType !== criterion.scopeType) {
      return { matched: false, resource: scope }
    }

    if (
      scopeType === "organization-unit" ||
      scopeType === "legal-entity" ||
      scopeType === "site" ||
      scopeType === "workplace"
    ) {
      const targetId = this.text(scope, "scopeId")

      if (targetId === null) {
        return this.error("governance_authority_reference_missing")
      }

      if (scopeType === "organization-unit") {
        const units = [...resources.values()].filter(
          (resource) =>
            resource.type === "organization-unit" &&
            this.text(resource, "organizationUnitId") === targetId,
        )

        if (units.length === 0) {
          return this.error("governance_authority_reference_missing")
        }

        if (units.length !== 1) {
          return this.error("governance_authority_resource_ambiguous")
        }
      } else if (!resources.has(this.resourceKey(scopeType, targetId))) {
        return this.error("governance_authority_reference_missing")
      }

      return {
        matched: "scopeId" in criterion && targetId === criterion.scopeId,
        resource: scope,
      }
    }

    if (scopeType === "region") {
      return {
        matched:
          "regionCode" in criterion && this.text(scope, "regionCode") === criterion.regionCode,
        resource: scope,
      }
    }

    if (scopeType !== "amount" || !("amount" in criterion)) {
      return { matched: false, resource: scope }
    }

    const minimum = this.nullableNumber(scope, "minimumAmount")
    const maximum = this.nullableNumber(scope, "maximumAmount")
    const currency = this.text(scope, "currencyCode")

    if (minimum === undefined || maximum === undefined || currency === null) {
      return this.error("governance_authority_reference_missing")
    }

    return {
      matched:
        currency === criterion.currencyCode &&
        (minimum === null || criterion.amount >= minimum) &&
        (maximum === null || criterion.amount <= maximum),
      resource: scope,
    }
  }

  private expandHolders(
    assignment: ResourceRevisionValue,
    allResources: ReadonlyArray<ResourceRevisionValue>,
    resources: ReadonlyMap<string, ResourceRevisionValue>,
  ):
    | ReadonlyArray<{
        employeeId: string
        holderType: "employee" | "organizational-office" | "collective-body"
        holderId: string
        collectiveDecision: CompanyCollectiveDecisionSnapshot | null
      }>
    | CompanyGovernanceAuthorityError {
    const holderType = this.text(assignment, "holderType")
    const holderId = this.text(assignment, "holderId")

    if (
      holderId === null ||
      (holderType !== "employee" &&
        holderType !== "organizational-office" &&
        holderType !== "collective-body")
    ) {
      return this.error("governance_authority_reference_missing")
    }

    if (holderType === "employee") {
      if (!resources.has(this.resourceKey("employee", holderId))) {
        return this.error("governance_authority_reference_missing")
      }

      return [{ employeeId: holderId, holderType, holderId, collectiveDecision: null }]
    }

    if (holderType === "organizational-office") {
      if (!resources.has(this.resourceKey("organizational-office", holderId))) {
        return this.error("governance_authority_reference_missing")
      }

      return allResources
        .filter(
          (resource) =>
            resource.type === "office-assignment" &&
            this.text(resource, "organizationalOfficeId") === holderId,
        )
        .map((resource) => this.text(resource, "employeeId"))
        .flatMap((employeeId) =>
          employeeId === null
            ? []
            : [{ employeeId, holderType, holderId, collectiveDecision: null }],
        )
    }

    const body = resources.get(this.resourceKey("collective-body", holderId))

    if (body === undefined) {
      return this.error("governance_authority_reference_missing")
    }

    const votingMembers = allResources
      .filter(
        (resource) =>
          resource.type === "collective-body-membership" &&
          this.text(resource, "collectiveBodyId") === holderId &&
          this.boolean(resource, "voting") === true,
      )
      .map((resource) => this.text(resource, "employeeId"))

    if (votingMembers.some((employeeId) => employeeId === null)) {
      return this.error("governance_authority_collective_body_invalid")
    }

    const memberIds = votingMembers.flatMap((employeeId) =>
      employeeId === null ? [] : [employeeId],
    )

    const quorumType = this.text(body, "quorumType")
    const quorumValue = this.number(body, "quorumValue")
    const decisionRule = this.text(body, "decisionRule")

    if (
      memberIds.length < 1 ||
      quorumValue === null ||
      (quorumType !== "count" && quorumType !== "percentage") ||
      (decisionRule !== "unanimity" &&
        decisionRule !== "majority" &&
        decisionRule !== "qualified-majority")
    ) {
      return this.error("governance_authority_collective_body_invalid")
    }

    const quorumRequired =
      quorumType === "count" ? quorumValue : Math.ceil((memberIds.length * quorumValue) / 100)

    const approvalRequired =
      decisionRule === "unanimity"
        ? memberIds.length
        : decisionRule === "majority"
          ? Math.floor(memberIds.length / 2) + 1
          : Math.ceil((memberIds.length * 2) / 3)

    if (quorumRequired > memberIds.length) {
      return this.error("governance_authority_collective_body_invalid")
    }

    const collectiveDecision: CompanyCollectiveDecisionSnapshot = {
      collectiveBodyId: body.id,
      votingMemberCount: memberIds.length,
      quorumRequired,
      approvalRequired,
      decisionRule,
    }

    return memberIds.map((employeeId) => ({
      employeeId,
      holderType,
      holderId,
      collectiveDecision,
    }))
  }

  private findEligibleEmployment(
    employeeId: string,
    allResources: ReadonlyArray<ResourceRevisionValue>,
    resources: ReadonlyMap<string, ResourceRevisionValue>,
  ): ResourceRevisionValue | null | CompanyGovernanceAuthorityError {
    if (!resources.has(this.resourceKey("employee", employeeId))) {
      return this.error("governance_authority_reference_missing")
    }

    const employments = allResources.filter(
      (resource) =>
        resource.type === "employment" &&
        this.text(resource, "employeeId") === employeeId &&
        (this.text(resource, "status") === "ACTIVE" ||
          this.text(resource, "status") === "ON_LEAVE"),
    )

    if (employments.length > 1) {
      return this.error("governance_authority_resource_ambiguous")
    }

    const employment = employments[0]

    return employment !== undefined && this.text(employment, "status") === "ACTIVE"
      ? employment
      : null
  }

  private resourceKey(type: string, id: string): string {
    return `${type}\u0000${id}`
  }

  private text(resource: ResourceRevisionValue, key: string): string | null {
    const value = resource.attributes[key]

    return typeof value === "string" && value.length > 0 ? value : null
  }

  private nullableText(resource: ResourceRevisionValue, key: string): string | null | undefined {
    const value = resource.attributes[key]

    return value === null || value === undefined
      ? value
      : typeof value === "string" && value.length > 0
        ? value
        : undefined
  }

  private boolean(resource: ResourceRevisionValue, key: string): boolean | null {
    const value = resource.attributes[key]

    return typeof value === "boolean" ? value : null
  }

  private number(resource: ResourceRevisionValue, key: string): number | null {
    const value = resource.attributes[key]

    return typeof value === "number" && Number.isFinite(value) ? value : null
  }

  private nullableNumber(resource: ResourceRevisionValue, key: string): number | null | undefined {
    const value = resource.attributes[key]

    return value === null || value === undefined
      ? value
      : typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined
  }

  private compare(left: string, right: string): number {
    return left < right ? -1 : left > right ? 1 : 0
  }

  private error(
    code: ConstructorParameters<typeof CompanyGovernanceAuthorityError>[0],
  ): CompanyGovernanceAuthorityError {
    return new CompanyGovernanceAuthorityError(code)
  }
}
