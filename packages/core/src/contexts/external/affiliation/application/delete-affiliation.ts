import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"

type Context = Readonly<{ affiliations: Pick<AffiliationRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type AffiliationDeletionPreparation = Readonly<{
  /** 連絡先のどの版もこの所属を持ち主にしていないことを確かめる文。 */
  unreferenced: (affiliationId: string) => readonly D1PreparedStatement[]
}>

/**
 * 所属を全ての版ごと消す。所属は危険度の低い記録なので、終わった所属も取り消した所属も消せる。役割、メモ、連絡先が指す
 * 所属と、別の所属が異動先として指す所属は消さない。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い所属と
 * して返す。
 */
export async function deleteAffiliation(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: AffiliationDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.affiliations.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "affiliation_not_found"
  if (result === "catalog_revision_conflict") return "affiliation_revision_conflict"
  if (typeof result === "string") return "affiliation_referenced"
  return result
}
