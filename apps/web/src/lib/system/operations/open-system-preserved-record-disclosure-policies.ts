import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

/** 保全記録の開示設定と監査を同時に扱う保存口を開く。 */
export function openSystemPreservedRecordDisclosurePolicies(
  context: Parameters<PreservedRecordDisclosurePolicyRepository["withAuthorization"]>[0] &
    SystemD1Context,
): ReturnType<PreservedRecordDisclosurePolicyRepository["withAuthorization"]> {
  return new PreservedRecordDisclosurePolicyRepository(createContext(context)).withAuthorization(
    context,
  )
}
