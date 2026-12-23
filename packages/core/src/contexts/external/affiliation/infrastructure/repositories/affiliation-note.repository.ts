import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationNoteRevisions as notes } from "@open-base/core/database/schema/external/affiliation"
import { AffiliationNoteChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-note-change.value"
import { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  affiliation_id: z.string(),
  body: z.string(),
  status: z.enum(["active", "retracted"]),
  reason: z.string().optional(),
})

const storage = { table: notes, target: "affiliation_note" }

type AffiliationNoteQuery = Omit<CatalogQuery, "search">

export class AffiliationNoteRepository {
  constructor(private readonly c: Context) {}

  /** 所属のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(affiliationId: string, query: AffiliationNoteQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(note: AffiliationNoteEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(note),
      key,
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

  private toRow(note: AffiliationNoteEntity): z.infer<typeof rowSchema> {
    return {
      id: note.id,
      expected_revision: note.version.expected_revision,
      affiliation_id: note.version.affiliation_id,
      body: note.version.body,
      status: note.version.status,
      reason: note.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new AffiliationNoteEntity({
      version: new AffiliationNoteChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
