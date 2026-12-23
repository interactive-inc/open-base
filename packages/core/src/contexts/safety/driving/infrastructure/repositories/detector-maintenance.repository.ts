import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingDetectorMaintenanceRevisions as records } from "@open-base/core/database/schema/safety/driving"
import type { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_detector_maintenance" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  detector_id: id,
  performed_on: date,
  performer_employee_id: id,
  kind: z.enum([
    "operation_check",
    "negative_check",
    "positive_check",
    "repair",
    "replacement",
    "other",
  ]),
  result: z.enum(["working", "not_working"]),
  note: text(1000).nullable(),
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})

type DetectorMaintenanceRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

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

    return this.c.var.revisions.read<DetectorMaintenanceRecord>(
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
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 最新の版。記録が無ければ null。 */
  async readState(id: string) {
    const rows = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    return row ? { maintenance: parse(row), revision: row.revision } : null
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
}
