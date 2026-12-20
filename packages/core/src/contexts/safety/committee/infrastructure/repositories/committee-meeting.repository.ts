import { sql } from "drizzle-orm"
import { committeeMeetingRevisions as meetings } from "@open-base/core/database/schema/safety/committee/committees"
import {
  committeeMeetingSchema,
  type CommitteeMeeting,
} from "@open-base/core/safety/committee/domain/committee-command"
import type { CommitteeMeetingEntity } from "@open-base/core/safety/committee/domain/entities/committee-meeting.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: meetings, target: "committee_meeting" }
const parse = (row: { snapshot_json: string }) =>
  committeeMeetingSchema.parse(JSON.parse(row.snapshot_json))

/** 委員会の開催と議事の記録の版。読んだ識別子と版をSystemの監査に残す。 */
export class CommitteeMeetingRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 開催の記録の最新の版か、一つの記録のすべての版を一覧する。委員会で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      committeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { committeeId, ...page } = query
    return readCatalogRevisions<CommitteeMeeting>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          committeeId === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.committee_id') = ${committeeId}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, meetings, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  async readState(id: string) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT revision, snapshot_json FROM ${meetings}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    return row ? { meeting: parse(row), revision: row.revision } : null
  }

  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${meetings.revision}) FROM ${meetings}
        WHERE ${meetings.recordId} = ${id}) = ${revision}`,
    )
  }

  save(meeting: CommitteeMeetingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: meeting.snapshot, key, references })
  }
}
