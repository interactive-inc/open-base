import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { organizationNoteRevisions as notes } from "@open-base/core/database/schema/external/organization"
import type { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  organization_id: id,
  department_id: id.nullable(),
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})

export type OrganizationNoteRecord = z.infer<typeof recordSchema>

const storage = { table: notes, target: "organization_note" }
const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

type OrganizationNoteQuery = Omit<CatalogQuery, "search"> & Readonly<{ department_id?: string }>

export class OrganizationNoteRepository {
  constructor(private readonly c: Context) {}

  /** 組織のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(organizationId: string, query: OrganizationNoteQuery) {
    const department =
      query.department_id === undefined
        ? sql``
        : sql` AND json_extract(current.snapshot_json, '$.department_id') = ${query.department_id}`

    return this.c.var.revisions.read<OrganizationNoteRecord>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(note: OrganizationNoteEntity, key: string) {
    const command = {
      id: note.id,
      expected_revision: note.baseRevision,
      organization_id: note.organizationId,
      department_id: note.departmentId,
      body: note.body,
      status: note.status,
      reason: note.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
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
}
