import { desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionMinutesRevisions as minutes } from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  storedMinutesSchema,
  type StoredMinutesCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type {
  MinutesEntity,
  MinutesVersion,
} from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: minutes, target: "resolution_minutes" }
const storedSchema = storedMinutesSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した会議の識別子を除く。 */
const parse = (row: { snapshot_json: string }): StoredMinutesCommand => {
  const { id: _, ...stored } = storedSchema.parse(JSON.parse(row.snapshot_json))
  return stored
}

export class MinutesRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 一つの会議の議事録のすべての版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return readCatalogRevisions<StoredMinutesCommand & { id: string }>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      { id: meetingId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 議事録の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(meetingId: string): Promise<MinutesVersion | null> {
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ revision: minutes.revision, snapshot_json: minutes.snapshotJson })
          .from(minutes)
          .where(eq(minutes.recordId, meetingId))
          .orderBy(desc(minutes.revision))
          .limit(1),
      ),
      ...this.c.guards,
    ])
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(meetingId: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, minutes, {
      id: meetingId,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(record: MinutesEntity, key: string) {
    const command = { id: record.snapshot.meeting_id, ...record.snapshot }
    return saveCatalogRevision(this.c, storage, { command, key })
  }
}
