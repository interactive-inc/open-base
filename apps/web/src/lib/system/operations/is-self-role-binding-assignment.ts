import { RoleBindingAssignmentService } from "@open-base/core/system/authorization/domain/services/role-binding-assignment.service"

const roleBindingAssignmentService = new RoleBindingAssignmentService()

/** 別の入口にも同じ自己付与の判定を公開する。 */
export function isSelfSystemRoleBindingAssignment(
  actorAccountId: string,
  targetAccountId: string,
): boolean {
  return roleBindingAssignmentService.isSelfAssignment(actorAccountId, targetAccountId)
}
