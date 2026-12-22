import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { RecordSourceRetirementRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-source-retirement.repository"

/** 原記録の撤去確定を照合文付きで読み書きするSystemの保存口を開く。 */
export function openSystemRecordSourceRetirements(
  context: Parameters<RecordSourceRetirementRepository["withAuthorization"]>[0] & SystemD1Context,
): ReturnType<RecordSourceRetirementRepository["withAuthorization"]> {
  return new RecordSourceRetirementRepository(createContext(context)).withAuthorization(context)
}
