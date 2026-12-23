import type { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"

/** 評価シートをAPIの応答の形にする。 */
export function reviewSheetResponse(sheet: ReviewSheetEntity) {
  return {
    id: sheet.id,
    cycle_id: sheet.cycleId,
    owner_account_id: sheet.ownerAccountId,
    employee_id: sheet.employeeId,
    revision: sheet.revision,
    status: sheet.status,
    goals: sheet.goals,
    evaluation_policy: sheet.evaluationPolicy.terms(),
    self_assessments: sheet.selfAssessments,
    approval: sheet.approval,
    created_at: sheet.createdAt,
    updated_at: sheet.updatedAt,
  }
}
