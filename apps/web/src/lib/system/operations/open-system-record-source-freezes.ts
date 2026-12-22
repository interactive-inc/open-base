import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { RecordSourceFreezeRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-source-freeze.repository"

/** 原記録の書込み停止世代を読み書きするSystemの保存口を開く。 */
export function openSystemRecordSourceFreezes(
  context: Parameters<RecordSourceFreezeRepository["withAuthorization"]>[0] & SystemD1Context,
): ReturnType<RecordSourceFreezeRepository["withAuthorization"]> {
  return new RecordSourceFreezeRepository(createContext(context)).withAuthorization(context)
}
