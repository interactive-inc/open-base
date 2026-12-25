import { CompanyConflictError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Employee = Readonly<{ id: EmployeeId; code: string }>

type Props = Readonly<{
  units: ReadonlyArray<OrganizationUnitPeriodValue>
  employees: ReadonlyArray<Employee>
  /** 責任の定義と、部署を範囲とする決裁範囲。どちらも最新の版。 */
  definitions: ReadonlyArray<ResourceRevisionValue>
}>

/** 発令が指す部署、従業員、責任の定義。発令は部署と従業員をコードで指す。 */
export class PersonnelReferencesValue {
  private static readonly MANAGER_CODES: ReadonlyArray<string | null> = [
    "MANAGER",
    "department_manager",
  ]

  readonly units
  readonly employees
  readonly definitions

  constructor(props: Props) {
    this.units = props.units
    this.employees = props.employees
    this.definitions = props.definitions
    Object.freeze(this)
  }

  /** まだ保存していない従業員も、上長や本人として指せるようにする。 */
  withEmployee(employee: Employee): PersonnelReferencesValue {
    return new PersonnelReferencesValue({ ...this, employees: [...this.employees, employee] })
  }

  /** その日の部署。閉じる発令は、部署が終わる当日にも指せる。 */
  findDepartment(
    props: Readonly<{ code: string; on: CalendarDate; allowsLastDay?: boolean }>,
  ): OrganizationUnitPeriodValue | CompanyConflictError {
    const units = this.units.filter((unit) => unit.code === props.code)

    const unit =
      units.find((candidate) => new HalfOpenPeriod(candidate).containsDate(props.on)) ??
      (props.allowsLastDay === true
        ? units.find((candidate) => candidate.endsOn === props.on)
        : undefined)

    return (
      unit ??
      new CompanyConflictError("利用できない部署が指定されています", "department_not_active")
    )
  }

  findEmployeeId(code: string | null): EmployeeId | null | CompanyConflictError {
    return code === null
      ? null
      : (this.employees.find((employee) => employee.code === code)?.id ??
          new CompanyConflictError("直属上司が見つかりません", "manager_not_active"))
  }

  codeOf(employeeId: string | null): string | null {
    return this.employees.find((employee) => employee.id === employeeId)?.code ?? null
  }

  departmentCodeOn(unitId: string, date: string): string | null {
    return (
      this.units.find(
        (unit) => unit.organizationUnitId === unitId && new HalfOpenPeriod(unit).containsDate(date),
      )?.code ?? null
    )
  }

  /** 部署の責任者を表す責任の定義か、その部署を範囲とする決裁範囲。 */
  managerDefinitions(
    type: "responsibility" | "authority-scope",
    unitId: string,
  ): ReadonlyArray<ResourceRevisionValue> {
    return this.definitions.filter(
      (definition) =>
        definition.type === type &&
        (type === "responsibility"
          ? PersonnelReferencesValue.MANAGER_CODES.includes(definition.readText("code"))
          : definition.readText("scopeType") === "organization-unit" &&
            definition.readText("scopeId") === unitId),
    )
  }
}
