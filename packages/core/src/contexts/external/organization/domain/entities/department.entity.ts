import {
  departmentCommandSchema,
  type DepartmentCommand,
} from "@open-base/core/external/organization/domain/organization-command"

export type DepartmentFailure = "department_revision_conflict" | "department_organization_fixed"

/**
 * 社外の組織の部署の版。組織は最初の版から変えない。期間の並びの形は命令の検査が、組織の中の木としての整合は
 * `check-department-tree.policy` が確かめる。
 */
export class DepartmentEntity {
  private constructor(readonly snapshot: Readonly<DepartmentCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: DepartmentCommand | null,
    input: DepartmentCommand,
  ): DepartmentEntity | DepartmentFailure {
    const next = Object.freeze(departmentCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "department_revision_conflict"
    if (previous && (previous.id !== next.id || previous.organization_id !== next.organization_id))
      return "department_organization_fixed"
    return new DepartmentEntity(next)
  }
}
