import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { RecognitionRepository } from "@open-base/core/talent/recognition/infrastructure/repositories/recognition.repository"

/**
 * 送った称賛を全ての版ごと消す。称賛は危険度の低い記録なので、取り消した称賛も、誤って送った称賛も消せる。消せるのは
 * 送った人だけで、他の人の称賛は無いものとして扱う。消した称賛の点はその月の上限に数えない。読んだ最新の版を前提にし、
 * 消したことは監査に残す。再送は無い称賛として返す。
 */
export async function deleteRecognition(
  repository: Pick<RecognitionRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "recognition_unavailable"
  if (typeof result === "string") return "stale_recognition_revision"
  return result
}
