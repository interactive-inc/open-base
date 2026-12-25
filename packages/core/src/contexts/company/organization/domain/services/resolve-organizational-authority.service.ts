import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { SystemAccountId } from "@open-base/core/company/kernel/domain/values/system-account-id.value"
import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import type { OrganizationalAuthorityEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority-evidence.value"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import type { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import type { ResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/responsibility-period.value"

type Props = Readonly<{
  day: WorkforceDayValue
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<ProcedureAuthorityCriterion>
  /** 条件が対象の部署の責任者のときの、対象の部署。 */
  targetUnitCode: string | null
  /** 今使えるアカウント。ほかのアカウントにつながる従業員は候補にしない。 */
  activeAccountIds: ReadonlySet<string>
}>

type Candidate = Readonly<{
  employeeId: EmployeeId
  evidence: OrganizationalAuthorityEvidence
}>

type QualifiedCandidate = Readonly<{
  employeeId: EmployeeId
  accountId: SystemAccountId
  qualification: Readonly<{
    criterionIndex: number
    evidence: OrganizationalAuthorityEvidence
  }>
}>

/** ある日の会社の状態だけから、判断できる人を条件ごとに選ぶ。食い違いや引けない相手があれば、誰も選ばない。 */
export class ResolveOrganizationalAuthorityService {
  constructor() {
    Object.freeze(this)
  }

  resolve(props: Props): ReadonlyArray<QualifiedCandidate> | OrganizationalAuthorityError {
    const violation = props.day.findViolation()

    if (violation !== null) {
      return violation
    }

    if (
      props.subjectEmployeeId !== null &&
      props.day.findEmployee(props.subjectEmployeeId) === undefined
    ) {
      return new OrganizationalAuthorityError("organizational_authority_subject_missing")
    }

    const accounts = new Map(
      props.day.accountLinks
        .filter((link) => props.activeAccountIds.has(link.accountId))
        .map((link) => [link.employeeId, link.accountId]),
    )

    const qualified: QualifiedCandidate[] = []

    for (const entry of props.criteria.entries()) {
      const candidates = this.candidatesOf(props, entry[1])

      if (candidates instanceof OrganizationalAuthorityError) {
        return candidates
      }

      for (const candidate of candidates) {
        const accountId = accounts.get(candidate.employeeId)

        if (
          accountId !== undefined &&
          candidate.employeeId !== props.subjectEmployeeId &&
          props.day.findEmployee(candidate.employeeId)?.isEligible === true
        ) {
          qualified.push({
            employeeId: candidate.employeeId,
            accountId,
            qualification: { criterionIndex: entry[0], evidence: candidate.evidence },
          })
        }
      }
    }

    return qualified
  }

  private candidatesOf(
    props: Props,
    criterion: ProcedureAuthorityCriterion,
  ): ReadonlyArray<Candidate> | OrganizationalAuthorityError {
    if (criterion.kind === "employee") {
      const employee = props.day.findEmployeeByCode(criterion.employeeCode)

      return employee === undefined
        ? new OrganizationalAuthorityError("organizational_authority_employee_reference_missing")
        : [
            {
              employeeId: employee.employeeId,
              evidence: { kind: "employee", employeeId: employee.employeeId },
            },
          ]
    }

    if (criterion.kind === "target_department_manager") {
      return this.inUnit(props, props.targetUnitCode, "MANAGER", (responsibility) => ({
        kind: "organization_manager",
        subjectAssignment: null,
        responsibility,
      }))
    }

    if (criterion.kind === "responsibility") {
      const evidenceOf = (
        responsibility: ResponsibilityPeriod,
      ): OrganizationalAuthorityEvidence => ({ kind: "responsibility", responsibility })

      return criterion.organizationUnitCode === null
        ? this.responsibilitiesOf(props.day, criterion.responsibilityType).map((held) => ({
            employeeId: held.employeeId,
            evidence: evidenceOf(held),
          }))
        : this.inUnit(
            props,
            criterion.organizationUnitCode,
            criterion.responsibilityType,
            evidenceOf,
          )
    }

    if (criterion.kind === "department_manager") {
      const subject =
        props.subjectEmployeeId === null
          ? undefined
          : props.day.findEmployee(props.subjectEmployeeId)

      return (subject?.assignments ?? [])
        .toSorted((left, right) => left.organizationUnitId.localeCompare(right.organizationUnitId))
        .flatMap((assignment) =>
          this.responsibilitiesOf(props.day, "MANAGER")
            .filter((held) => held.organizationUnitId === assignment.organizationUnitId)
            .map((responsibility) => ({
              employeeId: responsibility.employeeId,
              evidence: {
                kind: "organization_manager",
                subjectAssignment: assignment,
                responsibility,
              },
            })),
        )
    }

    if (criterion.kind === "direct_manager") {
      return this.relationsOf(props.day, props.subjectEmployeeId).map((relation) => ({
        employeeId: relation.managerEmployeeId,
        evidence: { kind: "direct_manager", relation },
      }))
    }

    return this.managementChain(props)
  }

  private inUnit(
    props: Props,
    code: string | null,
    responsibilityType: string,
    evidenceOf: (responsibility: ResponsibilityPeriod) => OrganizationalAuthorityEvidence,
  ): ReadonlyArray<Candidate> | OrganizationalAuthorityError {
    const unit = code === null ? undefined : props.day.findUnitByCode(code)

    return unit === undefined
      ? new OrganizationalAuthorityError("organizational_authority_organization_reference_missing")
      : this.responsibilitiesOf(props.day, responsibilityType)
          .filter((held) => held.organizationUnitId === unit.organizationUnitId)
          .map((held) => ({ employeeId: held.employeeId, evidence: evidenceOf(held) }))
  }

  /** 近い上長から順に、届く人を一度ずつ並べる。 */
  private managementChain(props: Props): ReadonlyArray<Candidate> {
    const pending = this.relationsOf(props.day, props.subjectEmployeeId).map((relation) => [
      relation,
    ])

    const visited = new Set<string | null>([props.subjectEmployeeId])
    const candidates: Candidate[] = []

    for (const path of pending) {
      const employeeId = path[path.length - 1]?.managerEmployeeId

      if (employeeId === undefined || visited.has(employeeId)) {
        continue
      }

      visited.add(employeeId)
      candidates.push({ employeeId, evidence: { kind: "management_chain", path } })

      pending.push(
        ...this.relationsOf(props.day, employeeId).map((relation) => [...path, relation]),
      )
    }

    return candidates
  }

  private relationsOf(
    day: WorkforceDayValue,
    employeeId: EmployeeId | null,
  ): ReadonlyArray<ManagementRelation> {
    return day.managementRelations
      .filter((relation) => relation.employeeId === employeeId)
      .toSorted(
        (left, right) =>
          left.managerEmployeeId.localeCompare(right.managerEmployeeId) ||
          left.organizationUnitId.localeCompare(right.organizationUnitId) ||
          left.reportingRelationId.localeCompare(right.reportingRelationId),
      )
  }

  private responsibilitiesOf(
    day: WorkforceDayValue,
    type: string,
  ): ReadonlyArray<ResponsibilityPeriod> {
    return day.employees
      .flatMap((employee) => employee.responsibilities)
      .filter((held) => held.responsibilityType === type)
      .toSorted(
        (left, right) =>
          left.employeeId.localeCompare(right.employeeId) ||
          left.organizationUnitId.localeCompare(right.organizationUnitId) ||
          left.periodId.localeCompare(right.periodId),
      )
  }
}
