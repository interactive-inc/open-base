import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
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
    const loaded = await this.deps.departmentsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const department = DepartmentEntity.change(latest, omitKeys(props, ["key"]))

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

    const others = tree.departments.filter((item) => item.id !== props.id)

    if (others.length >= OrganizationChangeValue.MAX_ORGANIZATION_DEPARTMENTS) {
      return new ConflictError("organization_department_limit")
    }

    const failure = checkDepartmentTreeService.checkDepartmentTree(props.organization_id, [
      ...others,
      {
        id: department.id,
        expected_revision: department.baseRevision,
        organization_id: department.organizationId,
        periods: department.periods,
        ending: department.ending,
        reason: department.reason,
      },
    ])

    if (failure) {
      return failure
    }

    return this.deps.departmentsRepository.save(department, props.key, [
      this.deps.departmentsRepository.requireTreeUnchanged(props.organization_id, tree.revisions),
    ])
  }
}
