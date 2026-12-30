export class RoleBindingAssignmentService {
  /** 自己付与の拒否を、すべてのロール割当の入口で共有する。 */
  isSelfAssignment(actorAccountId: string, targetAccountId: string): boolean {
    return actorAccountId === targetAccountId
  }
  /** 初期ロールに含まれる権限をすべて渡せるか。ロール自体が初期付与の対象かは呼び出し元で確かめる。 */
  coversInitialPermissions(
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
