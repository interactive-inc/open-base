import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationNoteRevisions as notes } from "@open-base/core/database/schema/external/affiliation/affiliations"
import {
  AffiliationChangeValue,
  type AffiliationNoteCommand,
} from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import type { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: notes, target: "affiliation_note" }
const parse = (row: { snapshot_json: string }) =>
  AffiliationChangeValue.affiliationNoteCommandSchema.parse(JSON.parse(row.snapshot_json))

export type AffiliationNoteQuery = Omit<CatalogQuery, "search">

export class AffiliationNoteRepository {
  constructor(private readonly c: Context) {}

  /** 所属のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(affiliationId: string, query: AffiliationNoteQuery) {
    return this.c.var.revisions.read<AffiliationNoteCommand>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.affiliation_id') = ${affiliationId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(notes, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(note: AffiliationNoteEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: note.id,
      expected_revision: note.baseRevision,
      affiliation_id: note.affiliationId,
      body: note.body,
      status: note.status,
      reason: note.reason,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }

  /** 所属のメモを全ての版ごと消し、消したことを同じバッチで監査に残す。別の所属のメモは無いものとして扱う。 */
  delete(command: RevisionToDelete, affiliationId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${notes.snapshotJson}, '$.affiliation_id') = ${affiliationId}`,
    })
  }
}
