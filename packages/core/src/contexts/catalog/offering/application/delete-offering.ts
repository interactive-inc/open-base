import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"

/**
 * 商品・サービスを全ての版ごと消す。商品・サービスは危険度の低い記録なので、提供を終えた記録も誤って登録した記録も
 * 消せる。在庫の品目、見積、受注、案件のどれかの版が商品を指している間は消さない。読んだ最新の版を前提にし、消した
 * ことは監査に残す。再送は無い記録として返す。
 */
export async function deleteOffering(
  repository: Pick<OfferingRepository, "delete">,
  input: CatalogDeletionCommand,
  /** 他の業務の記録がこの商品を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (offeringId: string) => readonly D1PreparedStatement[],
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await repository.delete(command, unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "offering_unavailable"
  if (result === "catalog_revision_conflict") return "offering_revision_conflict"
  if (typeof result === "string") return "offering_referenced"
  return result
}
