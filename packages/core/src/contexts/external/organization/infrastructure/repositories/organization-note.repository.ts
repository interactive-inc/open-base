import { sql } from "drizzle-orm"
import { organizationNoteRevisions as notes } from "@open-base/core/database/schema/external/organization/organizations"
import {
  organizationNoteCommandSchema,
  type OrganizationNoteCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import type { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: notes, target: "organization_note" }
const parse = (row: { snapshot_json: string }) =>
  organizationNoteCommandSchema.parse(JSON.parse(row.snapshot_json))

export type OrganizationNoteQuery = Omit<CatalogQuery, "search"> &
  Readonly<{ department_id?: string }>

export class OrganizationNoteRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 組織のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(organizationId: string, query: OrganizationNoteQuery) {
    const department =
      query.department_id === undefined
        ? sql``
        : sql` AND json_extract(current.snapshot_json, '$.department_id') = ${query.department_id}`
    return readCatalogRevisions<OrganizationNoteCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.organization_id') = ${organizationId}${department}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, notes, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(note: OrganizationNoteEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: note.snapshot, key, references })
  }

  /** 組織のメモを全ての版ごと消し、消したことを同じバッチで監査に残す。別の組織のメモは無いものとして扱う。 */
  delete(command: CatalogDeletionCommand, organizationId: string) {
    return deleteCatalogRecord(this.c, storage, {
      ...command,
      owner: sql`json_extract(${notes.snapshotJson}, '$.organization_id') = ${organizationId}`,
    })
  }
}
