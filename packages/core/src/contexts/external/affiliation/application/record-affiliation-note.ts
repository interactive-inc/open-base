import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
  notesRepository: AffiliationNoteRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  affiliation_id: string
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
  key: string
}>

/**
 * 所属へのメモの版を一つ足す。最初の版では所属が記録されていることを確かめる。所属は最初の版から変えない。本文は
 * 監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export class RecordAffiliationNote {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.notesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const note = AffiliationNoteEntity.change(latest, omitKeys(props, ["key"]))
    if (note instanceof ApplicationError) return note
    if (
      !latest &&
      (await this.deps.affiliationsRepository.readStatus(props.affiliation_id)) === null
    )
      return new NotFoundError("affiliation_not_found")
    return this.deps.notesRepository.save(note, props.key, [])
  }
}
