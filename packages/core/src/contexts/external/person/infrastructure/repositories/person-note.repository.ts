import { sql } from "drizzle-orm"
import { personNoteRevisions as notes } from "@open-base/core/database/schema/external/person/people"
import {
  personNoteCommandSchema,
  type PersonNoteCommand,
} from "@open-base/core/external/person/domain/person-command"
import type { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"

const storage = { table: notes, target: "person_note" }
const parse = (row: { snapshot_json: string }) =>
  personNoteCommandSchema.parse(JSON.parse(row.snapshot_json))

export type PersonNoteQuery = Omit<CatalogQuery, "search">

export class PersonNoteRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 人物のメモを一覧する。本文で検索しない。読んだメモの識別子と版だけを監査に残す。 */
  list(personId: string, query: PersonNoteQuery) {
    return readCatalogRevisions<PersonNoteCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.person_id') = ${personId}`,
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

  save(note: PersonNoteEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: note.snapshot, key, references })
  }

  /** 人物のメモを全ての版ごと消し、消したことを同じバッチで監査に残す。別の人物のメモは無いものとして扱う。 */
  delete(command: CatalogDeletionCommand, personId: string) {
    return deleteCatalogRecord(this.c, storage, {
      ...command,
      owner: sql`json_extract(${notes.snapshotJson}, '$.person_id') = ${personId}`,
    })
  }
}
