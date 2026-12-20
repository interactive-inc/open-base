import { sql } from "drizzle-orm"
import { drivingDetectorMaintenanceRevisions as records } from "@open-base/core/database/schema/safety/driving/driving"
import {
  detectorMaintenanceSchema,
  type DetectorMaintenance,
} from "@open-base/core/safety/driving/domain/driving-command"
import type { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_detector_maintenance" }
const parse = (row: { snapshot_json: string }) =>
  detectorMaintenanceSchema.parse(JSON.parse(row.snapshot_json))

/** 検知器の点検と手入れの版。読んだ識別子と版をSystemの監査に残す。 */
export class DetectorMaintenanceRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`detector_id` で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      detectorId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const { detectorId: filter, ...page } = query
    return readCatalogRevisions<DetectorMaintenance>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          filter === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.detector_id') = ${filter}`,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, records, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const [rows] = await this.c.db.batch<{ revision: number; snapshot_json: string }>([
      toD1Statement(
        this.c.db,
        sql`SELECT revision, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    return row ? { maintenance: parse(row), revision: row.revision } : null
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${records.revision}) FROM ${records}
        WHERE ${records.recordId} = ${id}) = ${revision}`,
    )
  }

  save(record: DetectorMaintenanceEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: record.snapshot, key, references })
  }
}
