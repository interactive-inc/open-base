import type { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"

/** 評価期間をAPIの応答の形にする。 */
export function reviewCycleResponse(cycle: ReviewCycleEntity) {
  return {
    id: cycle.id,
    name: cycle.name,
    starts_on: cycle.startsOn,
    ends_on: cycle.endsOn,
    evaluation_policy: cycle.evaluationPolicy.terms(),
    goals_procedure_key: cycle.goalsProcedureKey,
    evaluation_procedure_key: cycle.evaluationProcedureKey,
    created_by_account_id: cycle.createdByAccountId,
    created_at: cycle.createdAt,
  }
}
