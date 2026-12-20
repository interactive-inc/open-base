import type {
  TargetScope,
  TargetVisibility,
} from "@open-base/core/commerce/target/domain/target-command"

type Scoped = Readonly<{
  created_by: string
  owner_id: string
  scope: TargetScope
  visibility: TargetVisibility
}>

/** 目標を管理できるのは、登録した人と今の責任者だけ。変更の権限だけでは管理できない。 */
export function canManageTarget(target: Scoped, employeeId: string) {
  return target.created_by === employeeId || target.owner_id === employeeId
}

/**
 * 目標を閲覧できるか。登録した人、責任者、明示した閲覧者と、担当者の目標の本人に限る。範囲は最新の版で決め、
 * データベースの問い合わせも同じ条件で絞る。
 */
export function canViewTarget(target: Scoped, employeeId: string) {
  return (
    canManageTarget(target, employeeId) ||
    target.visibility.viewer_ids.includes(employeeId) ||
    (target.scope.kind === "employee" && target.scope.employee_id === employeeId)
  )
}
