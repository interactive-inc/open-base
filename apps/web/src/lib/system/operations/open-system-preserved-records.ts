import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"

/** 保全済み本文と確定記録の保存口を開く。 */
export function openSystemPreservedRecords(
  context: Parameters<PreservedRecordRepository["withAuthorization"]>[0] & SystemD1Context,
): ReturnType<PreservedRecordRepository["withAuthorization"]> {
  return new PreservedRecordRepository(createContext(context)).withAuthorization(context)
}
