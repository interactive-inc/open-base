import {
  departmentCommandSchema,
  MAX_ORGANIZATION_DEPARTMENTS,
  type DepartmentCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { checkDepartmentTree } from "@open-base/core/external/organization/domain/policies/check-department-tree.policy"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

type Context = Readonly<{
  organizations: Pick<OrganizationRepository, "exists">
  departments: Pick<
    OrganizationDepartmentRepository,
    "load" | "save" | "readTree" | "requireTreeUnchanged"
  >
}>

/**
 * 社外の組織の部署の版を一つ足す。組織のすべての部署を読み、保存する版に差し替えた木で、親と統合先が同じ組織に
 * あること、子の期間が親の期間に覆われること、どの日にも循環しないことを確かめる。読んでから保存するまでに組織の
 * 部署が変わっていないことを、保存と同じバッチで確かめる。
 */
export async function saveOrganizationDepartment(
  c: Context,
  input: DepartmentCommand,
  key: string,
) {
  const command = departmentCommandSchema.parse(input)
  const { replay, latest } = await c.departments.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const department = DepartmentEntity.change(latest, command)
  if (typeof department === "string") return department
  if (!(await c.organizations.exists(command.organization_id))) return "organization_not_found"
  const tree = await c.departments.readTree(command.organization_id)
  if (tree === "overflow") return "organization_department_limit"
  const others = tree.departments.filter((item) => item.id !== command.id)
  if (others.length >= MAX_ORGANIZATION_DEPARTMENTS) return "organization_department_limit"
  const failure = checkDepartmentTree(command.organization_id, [...others, department.snapshot])
  if (failure) return failure
  return c.departments.save(department, key, [
    c.departments.requireTreeUnchanged(command.organization_id, tree.revisions),
  ])
}
