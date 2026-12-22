/** 削除の判定に使う工程の形。最新の版の親と前の工程。 */
export type PlanDeletionNode = Readonly<{
  id: string
  parent_id: string | null
  depends_on: readonly string[]
}>

export type PlanPhaseDeletionFailure =
  | "plan_phase_has_children"
  | "plan_phase_has_dependents"
  | "plan_phase_has_reports"

export class PlanPhaseDeletionService {
  /**
   * 工程 `phaseId` を全ての版ごと消してよいか。子の工程（取り消したものも含む）、最新の版で前に置く工程、最新の版で指す
   * 作業報告が残る工程は消さない。消すと木と依存と報告が、無い工程を指すことになるため。先に子と報告を消すか移し、
   * 依存を外してから消す。データベースの trigger も同じ条件で拒否する。
   */
  checkPlanPhaseDeletion(
    phases: ReadonlyArray<PlanDeletionNode>,
    phaseId: string,
    hasReports: boolean,
  ): PlanPhaseDeletionFailure | null {
    const others = phases.filter((phase) => phase.id !== phaseId)
    if (others.some((phase) => phase.parent_id === phaseId)) return "plan_phase_has_children"
    if (others.some((phase) => phase.depends_on.includes(phaseId)))
      return "plan_phase_has_dependents"
    if (hasReports) return "plan_phase_has_reports"
    return null
  }
}
