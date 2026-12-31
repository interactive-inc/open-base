export class RoleBindingAssignmentService {
  /** 自己付与の拒否を、すべてのロール割当の入口で共有する。 */
  isSelfAssignment(actorAccountId: string, targetAccountId: string): boolean {
    return actorAccountId === targetAccountId
  }

  /** 初期付与と再委任で、対象の権限をすべて渡せるか。付与先やロール自体の適格性は呼び出し元が別に確認する。 */
  coversRolePermissions(
    actorPermissions: ReadonlySet<string>,
    rolePermissions: readonly string[],
  ): boolean {
    return (
      actorPermissions.has("system:admin") ||
      (actorPermissions.has("iam:write") &&
        rolePermissions.every((permission) => actorPermissions.has(permission)))
    )
  }
}
