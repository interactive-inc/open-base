import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ReadCanonicalOrganizationState } from "@open-base/core/company/organization/interface/queries/read-canonical-organization-state"

type Props = Readonly<{ organizationUnitCode: string }>

/**
 * 組織の単位に所属する（主務と兼務）在籍中の従業員を会社営業日の組織から返す。
 * 下位の単位は含まない。単位が存在しない場合は空配列を返す。
 */
export class ReadOrganizationUnitEmployeeIds {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Array<EmployeeId> | Error> {
    const snapshot = await new ReadCanonicalOrganizationState(this.c).execute()

    if (snapshot instanceof Error) {
      return snapshot
    }

    const unitIds = new Set(
      snapshot.organization.units
        .filter((unit) => unit.code === props.organizationUnitCode)
        .map((unit) => unit.organizationUnitId),
    )

    return snapshot.employees
      .filter(
        (employee) =>
          employee.employmentId !== null &&
          (employee.status === "ACTIVE" || employee.status === "ON_LEAVE") &&
          [
            ...(employee.primaryAssignment === null ? [] : [employee.primaryAssignment]),
            ...employee.concurrentAssignments,
          ].some((assignment) => unitIds.has(assignment.organizationUnitId)),
      )
      .map((employee) => employee.employeeId)
      .toSorted()
  }
}
