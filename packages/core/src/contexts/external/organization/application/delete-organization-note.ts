import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"

type Context = Readonly<{ notes: Pick<OrganizationNoteRepository, "delete"> }>

/**
 * 社外の組織へのメモを全ての版ごと消す。取り下げたメモも消せる。指定の組織のメモでなければ無いメモとして扱う。読んだ
 * 最新の版を前提にし、消したことは監査に残し、本文は残さない。再送は無いメモとして返す。
 */
export async function deleteOrganizationNote(
  c: Context,
  input: CatalogDeletionCommand,
  organizationId: string,
) {
  const result = await c.notes.delete(catalogDeletionCommandSchema.parse(input), organizationId)
  if (result === "catalog_record_unavailable") return "organization_note_not_found"
  if (typeof result === "string") return "organization_note_revision_conflict"
  return result
}
