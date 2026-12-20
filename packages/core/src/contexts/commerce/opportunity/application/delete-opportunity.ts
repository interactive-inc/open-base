import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

/** 合成側が他の業務の公開操作から用意する。 */
export type OpportunityDeletionPreparation = Readonly<{
  /** 営業活動、見積、受注、営業目標の見込みの写しのどれもこの商談を指していないことを確かめる文。 */
  unreferenced: (opportunityId: string) => readonly D1PreparedStatement[]
}>

/**
 * 商談を全ての版ごと消す。商談は危険度の低い記録なので、失注や取消の商談も誤って登録した商談も消せる。失注の理由などの
 * 任意の項目は版に残したまま消える。営業活動、見積、受注、見込みの写しが指す商談は消さず、指す側を先に消すまで断る。
 * 読んだ最新の版を前提にし、消したことは監査に残す。再送は無い商談として返す。
 */
export async function deleteOpportunity(
  repository: Pick<OpportunityRepository, "delete">,
  input: CatalogDeletionCommand,
  preparation: OpportunityDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await repository.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "opportunity_not_found"
  if (result === "catalog_revision_conflict") return "opportunity_revision_conflict"
  if (typeof result === "string") return "opportunity_referenced"
  return result
}
