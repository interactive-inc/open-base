import {
  affiliationNoteCommandSchema,
  type AffiliationNoteCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"

type Context = Readonly<{
  affiliations: Pick<AffiliationRepository, "readStatus">
  notes: Pick<AffiliationNoteRepository, "load" | "save">
}>

/**
 * 所属へのメモの版を一つ足す。最初の版では所属が記録されていることを確かめる。所属は最初の版から変えない。本文は
 * 監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export async function saveAffiliationNote(c: Context, input: AffiliationNoteCommand, key: string) {
  const command = affiliationNoteCommandSchema.parse(input)
  const { replay, latest } = await c.notes.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const note = AffiliationNoteEntity.change(latest, command)
  if (typeof note === "string") return note
  if (!latest && (await c.affiliations.readStatus(command.affiliation_id)) === null)
    return "affiliation_not_found"
  return c.notes.save(note, key, [])
}
