import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { resolutionItemRevisions as items } from "@open-base/core/database/schema/governance/resolution/resolutions"
import {
  storedMeetingResolutionSchema,
  type StoredMeetingResolutionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"
import type {
  MeetingResolutionEntity,
  MeetingResolutionVersion,
} from "@open-base/core/governance/resolution/domain/entities/meeting-resolution.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: items, target: "resolution_item" }
const storedSchema = storedMeetingResolutionSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した議題の識別子を除く。 */
const parse = (row: { snapshot_json: string }): StoredMeetingResolutionCommand => {
  const { id: _, ...stored } = storedSchema.parse(JSON.parse(row.snapshot_json))
  return stored
}

/** 一つの会議の決議の版の上限。議題は100まで。 */
const LIMIT = 1000

export class MeetingResolutionRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 一つの会議のすべての決議の版を、記録した人と時刻とともに返す。読んだ識別子と版を監査に残す。 */
  history(meetingId: string) {
    return readCatalogRevisions<StoredMeetingResolutionCommand & { id: string }>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.meeting_id') = ${meetingId}`,
      },
      { history: true, offset: 0, limit: LIMIT },
    )
  }

  /** 一つの会議の議題ごとの最新の決議の版。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatestFor(meetingId: string): Promise<MeetingResolutionVersion[]> {
    const latest = alias(items, "latest")
    const [result] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        new QueryBuilder()
          .select({ revision: items.revision, snapshot_json: items.snapshotJson })
          .from(items)
          .where(
            and(
              sql`json_extract(${items.snapshotJson}, '$.meeting_id') = ${meetingId}`,
              eq(
                items.revision,
                new QueryBuilder()
                  .select({ revision: sql<number>`max(${latest.revision})` })
                  .from(latest)
                  .where(eq(latest.recordId, items.recordId)),
              ),
            ),
          )
          .orderBy(items.recordId)
          .limit(LIMIT),
      ),
      ...this.c.guards,
    ])
    return (result?.results ?? []).map((row) => ({ revision: row.revision, snapshot: parse(row) }))
  }

  async load(agendaItemId: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, items, {
      id: agendaItemId,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(resolution: MeetingResolutionEntity, key: string) {
    const command = { id: resolution.snapshot.agenda_item_id, ...resolution.snapshot }
    return saveCatalogRevision(this.c, storage, { command, key })
  }
}
