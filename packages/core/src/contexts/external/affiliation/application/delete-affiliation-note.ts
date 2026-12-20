import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"

type Context = Readonly<{ notes: Pick<AffiliationNoteRepository, "delete"> }>

/**
 * 所属へのメモを全ての版ごと消す。取り下げたメモも消せる。指定の所属のメモでなければ無いメモとして扱う。読んだ最新の版を
 * 前提にし、消したことは監査に残し、本文は残さない。再送は無いメモとして返す。
 */
export async function deleteAffiliationNote(
  c: Context,
  input: CatalogDeletionCommand,
  affiliationId: string,
) {
  const result = await c.notes.delete(catalogDeletionCommandSchema.parse(input), affiliationId)
  if (result === "catalog_record_unavailable") return "affiliation_note_not_found"
  if (typeof result === "string") return "affiliation_note_revision_conflict"
  return result
}
