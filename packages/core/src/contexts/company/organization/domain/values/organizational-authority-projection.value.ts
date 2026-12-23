import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import { OrganizationalAuthorityError } from "@open-base/core/company/organization/domain/errors"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { WorkforcePeriodVersionValue } from "@open-base/core/company/workforce/domain/values/workforce-period-version.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"

type Props = Readonly<{
  snapshot: Readonly<{
    schemaVersion: 1
    source: "lifecycle"
    asOf: CalendarDate
    organizationRevision: number
    companyRevision?: number
  }>
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<
    | Readonly<{ kind: "employee"; employeeId: EmployeeId }>
    | Readonly<{ kind: "direct_manager" }>
    | Readonly<{ kind: "subject_organization_manager" }>
    | Readonly<{ kind: "target_organization_manager"; organizationUnitId: OrganizationUnitId }>
    | Readonly<{
        kind: "responsibility"
        responsibilityType: OrgResponsibilityTypeValue["type"]
        organizationUnitId: OrganizationUnitId | null
      }>
    | Readonly<{ kind: "management_chain" }>
  >
  states: ReadonlyArray<WorkforceStateValue>
  /** 同じ時点で解決した指揮命令。所属からの暗黙の補完は行わない。 */
  managementRelations: ReadonlyArray<ManagementRelation>
  accountLinks: ReadonlyArray<AccountEmployeeLink>
}>

/** 判断の資格を解決するために同じ時点で固定した、従業員の状態、上長関係、アカウントの対応と条件。 */
export class OrganizationalAuthorityProjectionValue {
  readonly snapshot: Props["snapshot"]
  readonly subjectEmployeeId: Props["subjectEmployeeId"]
  readonly criteria: Props["criteria"]
  readonly states: Props["states"]
  readonly managementRelations: Props["managementRelations"]
  readonly accountLinks: Props["accountLinks"]

  private constructor(props: Props) {
    this.snapshot = props.snapshot
    this.subjectEmployeeId = props.subjectEmployeeId
    this.criteria = props.criteria
    this.states = props.states
    this.managementRelations = props.managementRelations
    this.accountLinks = props.accountLinks
    Object.freeze(this)
  }

  /** 日付、参照先、版の重複、循環を確かめる。一つでも食い違えば候補を選ばない。 */
  static create(
    props: Props,
  ): OrganizationalAuthorityProjectionValue | OrganizationalAuthorityError {
    if (
      !Number.isSafeInteger(props.snapshot.organizationRevision) ||
      props.snapshot.organizationRevision < 0 ||
      (props.snapshot.companyRevision !== undefined &&
        (!Number.isSafeInteger(props.snapshot.companyRevision) ||
          props.snapshot.companyRevision < 0)) ||
      (props.managementRelations.some((relation) => "reportingRelationId" in relation) &&
        props.snapshot.companyRevision === undefined) ||
      !CalendarDateValue.isValid(props.snapshot.asOf)
    ) {
      return new OrganizationalAuthorityError("organizational_authority_snapshot_invalid")
    }

    const statesByEmployee = new Map<EmployeeId, WorkforceStateValue>()
    const periodIds = new Set<string>()

    for (const state of props.states) {
      if (statesByEmployee.has(state.employeeId)) {
        return new OrganizationalAuthorityError("organizational_authority_employee_duplicate")
      }

      statesByEmployee.set(state.employeeId, state)

      if (state.asOf !== props.snapshot.asOf) {
        return new OrganizationalAuthorityError("organizational_authority_state_as_of_mismatch")
      }

      const hasEligibleStatus = state.status === "ACTIVE" || state.status === "ON_LEAVE"

      if (
        hasEligibleStatus !== (state.employmentId !== null) ||
        ((state === undefined || !state.isEligible) &&
          (state.primaryAssignment !== null ||
            state.concurrentAssignments.length > 0 ||
            state.responsibilities.length > 0))
      ) {
        return new OrganizationalAuthorityError("organizational_authority_state_invalid")
      }

      for (const assignment of state.assignments) {
        if (
          state.employmentId === null ||
          assignment.employeeId !== state.employeeId ||
          assignment.employmentId !== state.employmentId ||
          !new WorkforcePeriodVersionValue(assignment).isCanonical ||
          assignment.isVoid ||
          !new HalfOpenPeriod(assignment).containsDate(props.snapshot.asOf) ||
          (assignment === state.primaryAssignment && assignment.assignmentType !== "PRIMARY") ||
          (assignment !== state.primaryAssignment && assignment.assignmentType !== "CONCURRENT")
        ) {
          return new OrganizationalAuthorityError("organizational_authority_period_invalid")
        }

        if (periodIds.has(assignment.periodId)) {
          return new OrganizationalAuthorityError("organizational_authority_period_duplicate")
        }

        periodIds.add(assignment.periodId)
      }

      for (const responsibility of state.responsibilities) {
        if (
          state.employmentId === null ||
          responsibility.employeeId !== state.employeeId ||
          responsibility.employmentId !== state.employmentId ||
          !OrgResponsibilityTypeValue.isValid(responsibility.responsibilityType) ||
          !new WorkforcePeriodVersionValue(responsibility).isCanonical ||
          responsibility.isVoid ||
          !new HalfOpenPeriod(responsibility).containsDate(props.snapshot.asOf) ||
          !state.assignments.some(
            (assignment) => assignment.organizationUnitId === responsibility.organizationUnitId,
          )
        ) {
          return new OrganizationalAuthorityError("organizational_authority_period_invalid")
        }

        if (periodIds.has(responsibility.periodId)) {
          return new OrganizationalAuthorityError("organizational_authority_period_duplicate")
        }

        periodIds.add(responsibility.periodId)
      }
    }

    if (props.subjectEmployeeId !== null && !statesByEmployee.has(props.subjectEmployeeId)) {
      return new OrganizationalAuthorityError("organizational_authority_subject_missing")
    }

    for (const criterion of props.criteria) {
      if (criterion.kind === "employee" && !statesByEmployee.has(criterion.employeeId)) {
        return new OrganizationalAuthorityError(
          "organizational_authority_employee_reference_missing",
        )
      }

      if (
        criterion.kind === "responsibility" &&
        !OrgResponsibilityTypeValue.isValid(criterion.responsibilityType)
      ) {
        return new OrganizationalAuthorityError("organizational_authority_period_invalid")
      }
    }

    const relationSources = new Set<string>()

    for (const relation of props.managementRelations) {
      if (relation.asOf !== props.snapshot.asOf) {
        return new OrganizationalAuthorityError("organizational_authority_state_as_of_mismatch")
      }

      const employee = statesByEmployee.get(relation.employeeId)
      const manager = statesByEmployee.get(relation.managerEmployeeId)

      if (employee === undefined || manager === undefined) {
        return new OrganizationalAuthorityError(
          "organizational_authority_employee_reference_missing",
        )
      }

      if (
        employee === undefined ||
        !employee.isEligible ||
        manager === undefined ||
        !manager.isEligible
      ) {
        return new OrganizationalAuthorityError("organizational_authority_state_invalid")
      }

      let source: string

      if ("assignmentPeriodId" in relation) {
        if (
          !employee.assignments.some(
            (assignment) =>
              assignment.periodId === relation.assignmentPeriodId &&
              assignment.revision === relation.assignmentRevision &&
              assignment.managerEmployeeId === relation.managerEmployeeId &&
              assignment.organizationUnitId === relation.organizationUnitId,
          )
        ) {
          return new OrganizationalAuthorityError("organizational_authority_period_invalid")
        }

        source = `assignment:${relation.assignmentPeriodId}`
      } else {
        if (
          relation.reportingRelationId.trim().length === 0 ||
          !Number.isSafeInteger(relation.reportingRelationRevision) ||
          relation.reportingRelationRevision < 1 ||
          relation.organizationUnitId.trim().length === 0
        ) {
          return new OrganizationalAuthorityError("organizational_authority_period_invalid")
        }

        source = `reporting-relation:${relation.reportingRelationId}`
      }

      if (relationSources.has(source)) {
        return new OrganizationalAuthorityError("organizational_authority_period_duplicate")
      }

      relationSources.add(source)
    }

    const linkedEmployees = new Set<EmployeeId>()
    const linkedAccounts = new Set<string>()

    for (const link of props.accountLinks) {
      if (!statesByEmployee.has(link.employeeId)) {
        return new OrganizationalAuthorityError("organizational_authority_account_employee_missing")
      }

      if (linkedEmployees.has(link.employeeId)) {
        return new OrganizationalAuthorityError(
          "organizational_authority_account_employee_duplicate",
        )
      }

      if (linkedAccounts.has(link.accountId)) {
        return new OrganizationalAuthorityError("organizational_authority_account_duplicate")
      }

      linkedEmployees.add(link.employeeId)
      linkedAccounts.add(link.accountId)
    }

    return new ManagementGraphValue({ relations: props.managementRelations }).hasCycle
      ? new OrganizationalAuthorityError("organizational_authority_manager_cycle")
      : new OrganizationalAuthorityProjectionValue(props)
  }
}
