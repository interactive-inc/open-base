import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingAlcoholCheckRevisions as records } from "@open-base/core/database/schema/safety/driving"
import type { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_alcohol_check" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const instant = z.iso.datetime({ offset: true })

const text = (max: number) => z.string().trim().min(1).max(max)

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  phase: z.enum(["before", "after"]),
  driver_employee_id: id,
  checker_employee_id: id,
  vehicle_id: id,
  checked_at: instant,
  observation: z.strictObject({
    method: z.enum(["in_person", "video", "voice", "other"]),
    note: text(1000).nullable(),
  }),
  detector: z
    .strictObject({
      detector_id: id,
      result: z.enum(["present", "absent"]),
    })
    .nullable(),
  instruction: text(1000).nullable(),
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
})

type AlcoholCheckRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 酒気帯びの有無の確認の版。読んだ識別子と版をSystemの監査に残す。 */
export class AlcoholCheckRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`driver_employee_id` で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      driverEmployeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const filter = query.driverEmployeeId
    const page = omitKeys(query, ["driverEmployeeId"])

    return this.c.var.revisions.read<AlcoholCheckRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          filter === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.driver_employee_id') = ${filter}`,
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

    return row ? { check: parse(row), revision: row.revision } : null
  }

  save(record: AlcoholCheckEntity, key: string) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      phase: record.phase,
      driver_employee_id: record.driverEmployeeId,
      checker_employee_id: record.checkerEmployeeId,
      vehicle_id: record.vehicleId,
      checked_at: record.checkedAt,
      observation: record.observation,
      detector: record.detector,
      instruction: record.instruction,
      recorded_on: record.recordedOn,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
