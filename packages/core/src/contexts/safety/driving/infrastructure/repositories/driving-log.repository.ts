import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import {
  drivingDetectorMaintenanceRevisions as maintenances,
  drivingDetectorRevisions as detectors,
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
  vehicle_revision: z.number().int().positive().nullable().optional(),
  duty: z.strictObject({ from: z.string(), to: z.string() }).optional(),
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

    const checked = sql`json_extract(${checks.snapshotJson}, '$.checked_at')`
    const checkedDay = sql`substr(${checked},1,10)`
    const detector = sql`json_extract(${checks.snapshotJson}, '$.detector.detector_id')`
    const performed = sql`json_extract(${maintenances.snapshotJson}, '$.performed_on')`

    const ordered =
      query.missingCheck === "before"
        ? sql`julianday(${checked}) <= julianday(${date})`
        : sql`julianday(${checked}) >= julianday(${date})`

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
            AND ${ordered}
            AND CASE WHEN json_type(current.snapshot_json, '$.duty') = 'object' THEN
                julianday(${checked}) BETWEEN julianday(json_extract(current.snapshot_json, '$.duty.from'))
                  AND julianday(json_extract(current.snapshot_json, '$.duty.to'))
              ELSE ${checkedDay}=substr(${date},1,10) END
            AND EXISTS (
              SELECT 1 FROM ${detectors}
              WHERE ${detectors.recordId}=${detector}
                AND ${isLatestCatalogRevision({ table: detectors }, detectors)}
                AND (json_extract(${detectors.snapshotJson}, '$.status')='in_use'
                  OR julianday(${detectors.recordedAt}) > julianday(${checked}))
            )
            AND (SELECT json_extract(${maintenances.snapshotJson}, '$.result') FROM ${maintenances}
              WHERE json_extract(${maintenances.snapshotJson}, '$.detector_id')=${detector}
                AND ${performed}<=${checkedDay}
                AND json_extract(${maintenances.snapshotJson}, '$.status')='recorded'
                AND ${isLatestCatalogRevision({ table: maintenances }, maintenances)}
              ORDER BY ${performed} DESC, json_extract(${maintenances.snapshotJson}, '$.result') ASC
              LIMIT 1)='working'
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

  save(
    record: DrivingLogEntity,
    key: string,
    basis?: Readonly<{ revision: number | null; guard: D1PreparedStatement }> | null,
  ) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      driver_employee_id: record.driverEmployeeId,
      vehicle_id: record.vehicleId,
      vehicle_revision: basis?.revision,
      duty: record.duty,
      started_at: record.startedAt,
      ended_at: record.endedAt,
      distance_km: record.distanceKm,
      note: record.note,
      recorded_on: record.recordedOn,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: basis ? [basis.guard] : [],
      same: (prior) =>
        Promise.resolve(
          this.restore(prior.snapshot_json).isSameAs(
            new DrivingLogChangeValue(omitKeys(command, ["vehicle_revision"])),
          ),
        ),
    })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return DrivingLogEntity.from(
      new DrivingLogChangeValue(
        omitKeys(rowSchema.parse(JSON.parse(snapshotJson)), ["vehicle_revision"]),
      ),
    )
  }
}
