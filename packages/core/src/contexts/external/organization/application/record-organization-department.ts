import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { CheckDepartmentTreeService } from "@open-base/core/external/organization/domain/services/check-department-tree.service"

const checkDepartmentTreeService = new CheckDepartmentTreeService()

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  departmentsRepository: OrganizationDepartmentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  periods: { starts_on: string; ends_on: string | null; name: string; parent_id: string | null }[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  reason?: string | undefined
  key: string
}>

/**
 * 社外の組織の部署の版を一つ足す。組織のすべての部署を読み、保存する版に差し替えた木で、親と統合先が同じ組織に
 * あること、子の期間が親の期間に覆われること、どの日にも循環しないことを確かめる。読んでから保存するまでに組織の
 * 部署が変わっていないことを、保存と同じバッチで確かめる。
 */
export class RecordOrganizationDepartment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new DepartmentChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      organization_id: props.organization_id,
      periods: props.periods,
      ending: props.ending,
      reason: props.reason,
    })

    const loaded = await this.deps.departmentsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const department = loaded.latest
      ? loaded.latest.change(command)
      : DepartmentEntity.open(command)

    if (department instanceof ApplicationError) {
      return department
    }

    if (!(await this.deps.organizationsRepository.exists(props.organization_id))) {
      return new NotFoundError("organization_not_found")
    }

    const tree = await this.deps.departmentsRepository.readTree(props.organization_id)

    if (tree instanceof ApplicationError) {
      return tree
    }

    const failure = checkDepartmentTreeService.checkDepartmentTree(props.organization_id, [
      ...tree.departments.filter((other) => other.id !== props.id).map((other) => other.version),
      command,
    ])

    if (failure) {
      return failure
    }

    return this.deps.departmentsRepository.save(department, props.key, tree.revisions)
  }
}
