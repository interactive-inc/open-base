import { sql } from "drizzle-orm"
import { affiliationNoteRevisions as notes } from "@open-base/core/database/schema/external/affiliation/affiliations"
import {
  affiliationNoteCommandSchema,
  type AffiliationNoteCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import type { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: notes, target: "affiliation_note" }
const parse = (row: { snapshot_json: string }) =>
  affiliationNoteCommandSchema.parse(JSON.parse(row.snapshot_json))

export type AffiliationNoteQuery = Omit<CatalogQuery, "search">

export class AffiliationNoteRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 所属のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(affiliationId: string, query: AffiliationNoteQuery) {
    return readCatalogRevisions<AffiliationNoteCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.affiliation_id') = ${affiliationId}`,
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

  save(note: AffiliationNoteEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: note.snapshot, key, references })
  }
}
