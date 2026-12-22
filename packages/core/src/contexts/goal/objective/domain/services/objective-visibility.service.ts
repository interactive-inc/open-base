import { type ObjectiveVisibility } from "@open-base/core/goal/objective/domain/values/objective-change.value"

/** 目標を読む人。主務の組織は合成側が Company の名簿で今日の所属から読む。 */
export type ObjectiveViewer = Readonly<{
  employeeId: string
  /** 今日の主務の組織。所属が無ければ null。 */
  organizationUnitId: string | null
}>

type Scoped = Readonly<{
  created_by: string
  owner_id: string
  organization_id: string
  visibility: ObjectiveVisibility
}>

export class ObjectiveVisibilityService {
  /** 目標を管理できるのは、登録した人と今の責任者だけ。管理の権限だけでは管理できない。 */
  canManageObjective(objective: Scoped, employeeId: string) {
    return objective.created_by === employeeId || objective.owner_id === employeeId
  }

  /**
   * 目標を閲覧できるか。登録した人、責任者、明示した閲覧者と、範囲に組織を含めたときの担当の組織を主務とする人に限る。
   * 範囲は最新の版で決め、過去の版の範囲では判断しない。データベースの問い合わせも同じ条件で絞る。
   */
  canViewObjective(objective: Scoped, viewer: ObjectiveViewer) {
    return (
      this.canManageObjective(objective, viewer.employeeId) ||
      objective.visibility.viewer_ids.includes(viewer.employeeId) ||
      (objective.visibility.organization &&
        viewer.organizationUnitId !== null &&
        objective.organization_id === viewer.organizationUnitId)
    )
  }
}
