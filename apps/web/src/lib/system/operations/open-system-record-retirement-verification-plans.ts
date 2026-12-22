import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { RecordRetirementVerificationPlanRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-retirement-verification-plan.repository"

/** 撤去検査計画を照合文付きで読み書きするSystemの保存口を開く。 */
export function openSystemRecordRetirementVerificationPlans(
  context: Parameters<RecordRetirementVerificationPlanRepository["withAuthorization"]>[0] &
    SystemD1Context,
): ReturnType<RecordRetirementVerificationPlanRepository["withAuthorization"]> {
  return new RecordRetirementVerificationPlanRepository(createContext(context)).withAuthorization(
    context,
  )
}
