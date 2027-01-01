import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import {
  drivingLogRevisions as records,
  drivingAlcoholCheckRevisions as checks,
} from "@open-base/core/database/schema/safety/driving"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"
import { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_log" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  driver_employee_id: z.string(),
  vehicle_id: z.string(),
  started_at: z.string(),
  ended_at: z.string(),
  distance_km: z.number().nullable(),
  note: z.string().nullable(),
  recorded_on: z.string(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 運転の日誌の版。読んだ識別子と版をSystemの監査に残す。 */
export class DrivingLogRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`vehicle_id` で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      vehicleId?: string
      missingCheck?: "before" | "after"
      driverEmployeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const filter = query.vehicleId
    const page = omitKeys(query, ["vehicleId", "missingCheck", "driverEmployeeId"])

    const date =
      query.missingCheck === "before"
        ? sql`json_extract(current.snapshot_json, '$.started_at')`
        : sql`json_extract(current.snapshot_json, '$.ended_at')`

    const driver = sql`json_extract(current.snapshot_json, '$.driver_employee_id')`
    const vehicle = sql`json_extract(current.snapshot_json, '$.vehicle_id')`

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          filter ? sql`${vehicle} = ${filter}` : undefined,
          query.driverEmployeeId ? sql`${driver} = ${query.driverEmployeeId}` : undefined,
          query.missingCheck
            ? sql`json_extract(current.snapshot_json, '$.status')='recorded' AND NOT EXISTS (
          SELECT 1 FROM ${checks}
          WHERE json_extract(${checks.snapshotJson}, '$.driver_employee_id')=${driver}
            AND json_extract(${checks.snapshotJson}, '$.vehicle_id')=${vehicle}
            AND json_extract(${checks.snapshotJson}, '$.phase')=${query.missingCheck}
            AND json_extract(${checks.snapshotJson}, '$.status')='recorded'
            AND substr(json_extract(${checks.snapshotJson}, '$.checked_at'),1,10)=substr(${date},1,10)
            AND ${isLatestCatalogRevision({ table: checks }, checks)}
        )`
            : undefined,
        ),
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(records, { id, key, compare: "latest" })).replay

    return {
      replay: replay ? this.restore(replay.snapshot_json) : null,
      state: await this.readState(id),
    }
  }

  /** 最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? this.restore(row.snapshot_json) : null
  }

  save(record: DrivingLogEntity, key: string) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      driver_employee_id: record.driverEmployeeId,
      vehicle_id: record.vehicleId,
      started_at: record.startedAt,
      ended_at: record.endedAt,
      distance_km: record.distanceKm,
      note: record.note,
      recorded_on: record.recordedOn,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return DrivingLogEntity.from(
      new DrivingLogChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
