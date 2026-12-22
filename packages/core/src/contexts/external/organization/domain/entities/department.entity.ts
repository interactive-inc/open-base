import { ConflictError } from "@open-base/core/lib/errors"
import {
  OrganizationChangeValue,
  type DepartmentCommand,
} from "@open-base/core/external/organization/domain/values/organization-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  organizationId: string
  periods: {
    starts_on: string
    ends_on: string | null
    name: string
    parent_id: string | null
  }[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  reason: string | undefined
}>

/**
 * 社外の組織の部署の版。組織は最初の版から変えない。期間の並びの形は命令の検査が、組織の中の木としての整合は
 * `check-department-tree.policy` が確かめる。
 */
export class DepartmentEntity {
  readonly id
  readonly baseRevision
  readonly organizationId
  readonly periods
  readonly ending
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.organizationId = props.organizationId
    this.periods = props.periods
    this.ending = props.ending
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: DepartmentCommand | null,
    input: DepartmentCommand,
  ): DepartmentEntity | ConflictError {
    const next = Object.freeze(OrganizationChangeValue.departmentCommandSchema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("department_revision_conflict")
    }

    if (
      previous &&
      (previous.id !== next.id || previous.organization_id !== next.organization_id)
    ) {
      return new ConflictError("department_organization_fixed")
    }

    return new DepartmentEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      organizationId: next.organization_id,
      periods: next.periods,
      ending: next.ending,
      reason: next.reason,
    })
  }
}
