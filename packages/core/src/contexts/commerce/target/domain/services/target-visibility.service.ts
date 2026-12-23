type Managed = Readonly<{
  created_by: string
  owner_id: string
}>

type Scoped = Managed &
  Readonly<{
    scope:
      | { kind: "company" }
      | { kind: "organization"; organization_id: string }
      | { kind: "employee"; employee_id: string }
    visibility: Readonly<{ viewer_ids: readonly string[] }>
  }>

export class TargetVisibilityService {
  /** 目標を管理できるのは、登録した人と今の責任者だけ。変更の権限だけでは管理できない。 */
  canManageTarget(target: Managed, employeeId: string) {
    return target.created_by === employeeId || target.owner_id === employeeId
  }

  /**
   * 目標を閲覧できるか。登録した人、責任者、明示した閲覧者と、担当者の目標の本人に限る。範囲は最新の版で決め、
   * データベースの問い合わせも同じ条件で絞る。
   */
  canViewTarget(target: Scoped, employeeId: string) {
    return (
      this.canManageTarget(target, employeeId) ||
      target.visibility.viewer_ids.includes(employeeId) ||
      (target.scope.kind === "employee" && target.scope.employee_id === employeeId)
    )
  }
}
