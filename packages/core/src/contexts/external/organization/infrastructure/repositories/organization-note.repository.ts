import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { organizationNoteRevisions as notes } from "@open-base/core/database/schema/external/organization"
import { OrganizationNoteChangeValue } from "@open-base/core/external/organization/domain/values/organization-note-change.value"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  organization_id: z.string(),
  department_id: z.string().nullable(),
  body: z.string(),
  status: z.enum(["active", "retracted"]),
  reason: z.string().optional(),
})

const storage = { table: notes, target: "organization_note" }

type OrganizationNoteQuery = Omit<CatalogQuery, "search"> & Readonly<{ department_id?: string }>

export class OrganizationNoteRepository {
  constructor(private readonly c: Context) {}

  /** 組織のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(organizationId: string, query: OrganizationNoteQuery) {
    const department =
      query.department_id === undefined
        ? sql``
        : sql` AND json_extract(current.snapshot_json, '$.department_id') = ${query.department_id}`

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.organization_id') = ${organizationId}${department}`,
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

  save(note: OrganizationNoteEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(note),
      key,
    })
  }

  /** 組織のメモを全ての版ごと消し、消したことを同じバッチで監査に残す。別の組織のメモは無いものとして扱う。 */
  delete(command: RevisionToDelete, organizationId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${notes.snapshotJson}, '$.organization_id') = ${organizationId}`,
    })
  }

  private toRow(note: OrganizationNoteEntity): z.infer<typeof rowSchema> {
    return {
      id: note.id,
      expected_revision: note.version.expected_revision,
      organization_id: note.version.organization_id,
      department_id: note.version.department_id,
      body: note.version.body,
      status: note.version.status,
      reason: note.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new OrganizationNoteEntity({
      version: new OrganizationNoteChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
