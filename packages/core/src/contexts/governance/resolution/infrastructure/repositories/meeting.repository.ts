import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionMeetingRevisions as meetings } from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  storedMeetingSchema,
  type MeetingBody,
  type StoredMeetingCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type {
  MeetingEntity,
  MeetingVersion,
} from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: meetings, target: "resolution_meeting" }
const parse = (row: { snapshot_json: string }) =>
  storedMeetingSchema.parse(JSON.parse(row.snapshot_json))

export class MeetingRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 会議の最新の版か、一つの会議のすべての版を、記録した人と時刻とともに返す。会議体と状態で絞る。読んだ識別子と版を
   * 監査に残す。
   */
  list(
    query: Readonly<{
      id?: string
      body?: MeetingBody
      status?: StoredMeetingCommand["status"]
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { body, status, ...page } = query
    const filters: SQL[] = [
      ...(body === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.body') = ${body}`]),
      ...(status === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.status') = ${status}`]),
    ]
    return readCatalogRevisions<StoredMeetingCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 会議の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<MeetingVersion | null> {
    return this.read(
      new QueryBuilder()
        .select({ revision: meetings.revision, snapshot_json: meetings.snapshotJson })
        .from(meetings)
        .where(eq(meetings.recordId, id))
        .orderBy(desc(meetings.revision))
        .limit(1),
    )
  }

  /** 会議のある版。記録が無ければ null。 */
  async readRevision(id: string, revision: number): Promise<MeetingVersion | null> {
    return this.read(
      new QueryBuilder()
        .select({ revision: meetings.revision, snapshot_json: meetings.snapshotJson })
        .from(meetings)
        .where(and(eq(meetings.recordId, id), eq(meetings.revision, revision))),
    )
  }

  private async read(query: Parameters<typeof toD1Statement>[1]) {
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(this.c.db, query),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, meetings, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(meeting: MeetingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: meeting.snapshot, key, references })
  }
}
