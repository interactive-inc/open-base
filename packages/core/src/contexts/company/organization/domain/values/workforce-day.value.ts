import type { EmploymentStatus } from "@open-base/core/company/employment/domain/values/employment-status.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import {
  InvalidOrganizationUnitProjectionError,
  OrganizationalAuthorityError,
} from "@open-base/core/company/organization/domain/errors"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import type { AccountEmployeeLink } from "@open-base/core/company/workforce/domain/values/account-employee-link.value"
import type { AssignmentPeriod } from "@open-base/core/company/workforce/domain/values/assignment-period.value"
import type { ResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/responsibility-period.value"
import { WorkforceStateValue } from "@open-base/core/company/workforce/domain/values/workforce-state.value"

type CreateProps = Readonly<{
  asOf: CalendarDate
  companyRevision: number
  organizationRevision: number
  employees: ReadonlyArray<
    Readonly<{
      id: EmployeeId
      code: string | null
      /** 人事の記録の版。変える前に、確かめた版と比べる。 */
      revision: number
      status: EmploymentStatus
      employmentId: string | null
    }>
  >
  /** その日に有効な版。期間は、次の版が始まる日で閉じておく。 */
  resources: ReadonlyArray<ResourceRevisionValue>
}>

type Props = Readonly<{
  asOf: CalendarDate
  companyRevision: number
  organizationRevision: number
  units: ReadonlyArray<OrganizationUnitPeriodValue>
  employees: ReadonlyArray<WorkforceStateValue>
  managementRelations: ReadonlyArray<ManagementRelation>
  accountLinks: ReadonlyArray<AccountEmployeeLink>
  codes: ReadonlyMap<string, string | null>
  revisions: ReadonlyMap<string, number>
}>

/** ある日の会社。部署、従業員の状態、上長の関係、アカウントの対応を、台帳の一つの版から揃える。 */
export class WorkforceDayValue {
  readonly asOf: Props["asOf"]
  readonly companyRevision: Props["companyRevision"]
  readonly organizationRevision: Props["organizationRevision"]
  readonly units: Props["units"]
  readonly employees: Props["employees"]
  readonly managementRelations: Props["managementRelations"]
  readonly accountLinks: Props["accountLinks"]
  private readonly codes: Props["codes"]
  private readonly revisions: Props["revisions"]

  private constructor(props: Props) {
    this.asOf = props.asOf
    this.companyRevision = props.companyRevision
    this.organizationRevision = props.organizationRevision
    this.units = Object.freeze([...props.units])
    this.employees = Object.freeze([...props.employees])
    this.managementRelations = Object.freeze([...props.managementRelations])
    this.accountLinks = Object.freeze([...props.accountLinks])
    this.codes = props.codes
    this.revisions = props.revisions
    Object.freeze(this)
  }

  /** 識別子や部署の形が壊れていれば例外にし、状態を一つに決められない従業員がいれば理由を返す。 */
  static create(props: CreateProps): WorkforceDayValue | WorkforceStateResolutionError {
    const ofType = (type: ResourceRevisionValue["type"]) =>
      props.resources.filter((resource) => resource.type === type)

    const assignments = WorkforceDayValue.byEmployee(
      ofType("assignment").map((resource) => WorkforceDayValue.assignmentOf(resource)),
    )

    const responsibilities = WorkforceDayValue.byEmployee(
      WorkforceDayValue.responsibilitiesOf(props.resources),
    )

    const employees: WorkforceStateValue[] = []

    for (const employee of props.employees) {
      const state = WorkforceStateValue.create({
        employeeId: employee.id,
        asOf: props.asOf,
        status: employee.status,
        employmentId:
          employee.employmentId === null
            ? null
            : WorkforceIdValue.restore("employment", employee.employmentId),
        assignments: assignments.get(employee.id) ?? [],
        responsibilities: responsibilities.get(employee.id) ?? [],
      })

      if (state instanceof WorkforceStateResolutionError) {
        return state
      }

      employees.push(state)
    }

    return new WorkforceDayValue({
      asOf: props.asOf,
      companyRevision: props.companyRevision,
      organizationRevision: props.organizationRevision,
      employees,
      units: ofType("organization-unit").map((resource) => {
        const unit = OrganizationUnitPeriodValue.fromResource(resource)

        if (unit === null) {
          throw new InvalidOrganizationUnitProjectionError()
        }

        return unit
      }),
      managementRelations: ofType("reporting-relation").map((resource) => ({
        employeeId: WorkforceDayValue.employeeIdOf(resource, "employeeId"),
        managerEmployeeId: WorkforceDayValue.employeeIdOf(resource, "managerEmployeeId"),
        organizationUnitId: WorkforceDayValue.unitIdOf(resource, "organizationUnitId"),
        reportingRelationId: resource.id,
        reportingRelationRevision: resource.revision,
      })),
      accountLinks: ofType("account-employee-link").map((resource) => ({
        accountId: WorkforceIdValue.restore("system_account", resource.readText("accountId") ?? ""),
        employeeId: WorkforceDayValue.employeeIdOf(resource, "employeeId"),
      })),
      codes: new Map(props.employees.map((employee) => [employee.id, employee.code])),
      revisions: new Map(props.employees.map((employee) => [employee.id, employee.revision])),
    })
  }

  /**
   * 判断の資格を決めるのに使えない理由。いない人や退職した人を指す関係、上長の輪、一人に決まらないアカウントの
   * 対応が一つでもあれば、候補を選ばせない。
   */
  findViolation(): OrganizationalAuthorityError | null {
    for (const relation of this.managementRelations) {
      const employee = this.findEmployee(relation.employeeId)
      const manager = this.findEmployee(relation.managerEmployeeId)

      if (employee === undefined || manager === undefined) {
        return new OrganizationalAuthorityError(
          "organizational_authority_employee_reference_missing",
        )
      }

      if (!employee.isEligible || !manager.isEligible) {
        return new OrganizationalAuthorityError("organizational_authority_state_invalid")
      }
    }

    if (new ManagementGraphValue({ relations: this.managementRelations }).hasCycle) {
      return new OrganizationalAuthorityError("organizational_authority_manager_cycle")
    }

    if (this.accountLinks.some((link) => this.findEmployee(link.employeeId) === undefined)) {
      return new OrganizationalAuthorityError("organizational_authority_account_employee_missing")
    }

    if (new Set(this.accountLinks.map((link) => link.employeeId)).size < this.accountLinks.length) {
      return new OrganizationalAuthorityError("organizational_authority_account_employee_duplicate")
    }

    return new Set(this.accountLinks.map((link) => link.accountId)).size < this.accountLinks.length
      ? new OrganizationalAuthorityError("organizational_authority_account_duplicate")
      : null
  }

  findEmployee(employeeId: string): WorkforceStateValue | undefined {
    return this.employees.find((employee) => employee.employeeId === employeeId)
  }

  findEmployeeByCode(code: string): WorkforceStateValue | undefined {
    return this.employees.find((employee) => this.codes.get(employee.employeeId) === code)
  }

  findUnit(organizationUnitId: string): OrganizationUnitPeriodValue | undefined {
    return this.units.find((unit) => unit.organizationUnitId === organizationUnitId)
  }

  findUnitByCode(code: string): OrganizationUnitPeriodValue | undefined {
    return this.units.find((unit) => unit.code === code)
  }

  codeOf(employeeId: string): string | null {
    return this.codes.get(employeeId) ?? null
  }

  revisionOf(employeeId: string): number {
    return this.revisions.get(employeeId) ?? 0
  }

  private static byEmployee<Period extends Readonly<{ employeeId: EmployeeId }>>(
    periods: ReadonlyArray<Period>,
  ): ReadonlyMap<string, ReadonlyArray<Period>> {
    const grouped = new Map<string, Period[]>()

    for (const period of periods) {
      const owned = grouped.get(period.employeeId)

      if (owned === undefined) {
        grouped.set(period.employeeId, [period])
      } else {
        owned.push(period)
      }
    }

    return grouped
  }

  private static assignmentOf(resource: ResourceRevisionValue): AssignmentPeriod {
    return Object.freeze({
      periodId: WorkforceIdValue.restore("period", resource.id),
      revision: resource.revision,
      employeeId: WorkforceDayValue.employeeIdOf(resource, "employeeId"),
      employmentId: WorkforceIdValue.restore("employment", resource.readText("employmentId") ?? ""),
      organizationUnitId: WorkforceDayValue.unitIdOf(resource, "organizationUnitId"),
      assignmentType: resource.readText("assignmentType") === "PRIMARY" ? "PRIMARY" : "CONCURRENT",
      positionTitle: resource.readText("positionTitle"),
      startsOn: resource.effectiveFrom,
      endsOn: resource.effectiveTo,
    })
  }

  /** 部署を範囲にした責任だけを、組織の責任として読む。発令が書いた責任者の古い符号は、今の符号にそろえる。 */
  private static responsibilitiesOf(
    resources: ReadonlyArray<ResourceRevisionValue>,
  ): ReadonlyArray<ResponsibilityPeriod> {
    const find = (type: ResourceRevisionValue["type"], id: string | null) =>
      resources.find((resource) => resource.type === type && resource.id === id)

    return resources.flatMap((resource) => {
      if (
        resource.type !== "responsibility-assignment" ||
        resource.readText("holderType") !== "employee"
      ) {
        return []
      }

      const scope = find("authority-scope", resource.readText("authorityScopeId"))
      const code = find("responsibility", resource.readText("responsibilityId"))?.readText("code")
      const type = code === "department_manager" ? "MANAGER" : code

      if (
        scope?.readText("scopeType") !== "organization-unit" ||
        type === null ||
        type === undefined ||
        !OrgResponsibilityTypeValue.isValid(type)
      ) {
        return []
      }

      return [
        Object.freeze({
          periodId: WorkforceIdValue.restore("period", resource.id),
          revision: resource.revision,
          employeeId: WorkforceDayValue.employeeIdOf(resource, "holderId"),
          organizationUnitId: WorkforceDayValue.unitIdOf(scope, "scopeId"),
          responsibilityType: type,
          startsOn: resource.effectiveFrom,
          endsOn: resource.effectiveTo,
        }),
      ]
    })
  }

  private static employeeIdOf(resource: ResourceRevisionValue, attribute: string): EmployeeId {
    return WorkforceIdValue.restore("employee", resource.readText(attribute) ?? "")
  }

  private static unitIdOf(resource: ResourceRevisionValue, attribute: string): OrganizationUnitId {
    return WorkforceIdValue.restore("organization_unit", resource.readText(attribute) ?? "")
  }
}
