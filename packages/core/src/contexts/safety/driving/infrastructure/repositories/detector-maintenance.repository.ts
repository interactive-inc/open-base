import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingDetectorMaintenanceRevisions as records } from "@open-base/core/database/schema/safety/driving"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_detector_maintenance" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  detector_id: z.string(),
  performed_on: z.string(),
  performer_employee_id: z.string(),
  kind: z.enum([
    "operation_check",
    "negative_check",
    "positive_check",
    "repair",
    "replacement",
    "other",
  ]),
  result: z.enum(["working", "not_working"]),
  note: z.string().nullable(),
  recorded_on: z.string(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 検知器の点検と手入れの版。読んだ識別子と版をSystemの監査に残す。 */
export class DetectorMaintenanceRepository {
  constructor(private readonly c: Context) {}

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
    const filter = query.detectorId
    const page = omitKeys(query, ["detectorId"])

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

  save(record: DetectorMaintenanceEntity, key: string) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      detector_id: record.detectorId,
      performed_on: record.performedOn,
      performer_employee_id: record.performerEmployeeId,
      kind: record.kind,
      result: record.result,
      note: record.note,
      recorded_on: record.recordedOn,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return DetectorMaintenanceEntity.from(
      new DetectorMaintenanceChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
