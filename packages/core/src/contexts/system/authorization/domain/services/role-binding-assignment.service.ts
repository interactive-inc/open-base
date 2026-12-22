export class RoleBindingAssignmentService {
  /** 自己付与の拒否を、すべてのロール割当の入口で共有する。 */
  isSelfAssignment(actorAccountId: string, targetAccountId: string): boolean {
    return actorAccountId === targetAccountId
  }
}
