import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { RecordRetirementVerificationReceiptRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-retirement-verification-receipt.repository"

/** 撤去検査の受領記録を照合文付きで読み書きするSystemの保存口を開く。 */
export function openSystemRecordRetirementVerificationReceipts(
  context: Parameters<RecordRetirementVerificationReceiptRepository["withAuthorization"]>[0] &
    SystemD1Context,
): ReturnType<RecordRetirementVerificationReceiptRepository["withAuthorization"]> {
  return new RecordRetirementVerificationReceiptRepository(
    createContext(context),
  ).withAuthorization(context)
}
