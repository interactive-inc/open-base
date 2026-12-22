import { type SystemD1Context, createContext } from "@open-base/core/lib/database/execution-context"
import { RecordCoveragePageRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-coverage-page.repository"

/** 記録網羅ページを照合文付きで読み書きするSystemの保存口を開く。 */
export function openSystemRecordCoveragePages(
  context: Parameters<RecordCoveragePageRepository["withAuthorization"]>[0] & SystemD1Context,
): ReturnType<RecordCoveragePageRepository["withAuthorization"]> {
  return new RecordCoveragePageRepository(createContext(context)).withAuthorization(context)
}
