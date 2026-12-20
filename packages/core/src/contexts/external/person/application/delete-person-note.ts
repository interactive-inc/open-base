import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"

type Context = Readonly<{ notes: Pick<PersonNoteRepository, "delete"> }>

/**
 * 社外の人物へのメモを全ての版ごと消す。取り下げたメモも消せる。指定の人物のメモでなければ無いメモとして扱う。読んだ
 * 最新の版を前提にし、消したことは監査に残し、本文は残さない。再送は無いメモとして返す。
 */
export async function deletePersonNote(
  c: Context,
  input: CatalogDeletionCommand,
  personId: string,
) {
  const result = await c.notes.delete(catalogDeletionCommandSchema.parse(input), personId)
  if (result === "catalog_record_unavailable") return "person_note_not_found"
  if (typeof result === "string") return "person_note_revision_conflict"
  return result
}
