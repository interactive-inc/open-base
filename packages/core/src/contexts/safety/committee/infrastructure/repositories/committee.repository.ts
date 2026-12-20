import { sql } from "drizzle-orm"
import { committeeRevisions as committees } from "@open-base/core/database/schema/safety/committee/committees"
import {
  committeeSchema,
  type Committee,
} from "@open-base/core/safety/committee/domain/committee-command"
import type { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: committees, target: "committee" }
const parse = (row: { snapshot_json: string }) =>
  committeeSchema.parse(JSON.parse(row.snapshot_json))

/** 委員会の構成の版。読んだ識別子と版をSystemの監査に残す。 */
export class CommitteeRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 委員会の最新の版か、一つの委員会のすべての版を一覧する。名前で検索できる。 */
  list(
    query: Readonly<{
      id?: string
      search?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    return readCatalogRevisions<Committee>(this.c, { ...storage, predicate: () => sql`0` }, query)
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, committees, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 委員会の最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT revision, snapshot_json FROM ${committees}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    return row ? { committee: parse(row), revision: row.revision } : null
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${committees.revision}) FROM ${committees}
        WHERE ${committees.recordId} = ${id}) = ${revision}`,
    )
  }

  save(committee: CommitteeEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: committee.snapshot, key, references })
  }
}
