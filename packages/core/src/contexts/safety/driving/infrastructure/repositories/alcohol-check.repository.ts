import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { DrivingRetentionValue } from "@open-base/core/safety/driving/domain/values/driving-retention.value"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { and, or, sql } from "drizzle-orm"
import { z } from "zod"
import { drivingAlcoholCheckRevisions as records } from "@open-base/core/database/schema/safety/driving"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_alcohol_check" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  phase: z.enum(["before", "after"]),
  driver_employee_id: z.string(),
  checker_employee_id: z.string(),
  vehicle_id: z.string(),
  checked_at: z.string(),
  observation: z.strictObject({
    method: z.enum(["in_person", "video", "voice", "other"]),
    note: z.string().nullable(),
  }),
  detector: z
    .strictObject({
      detector_id: z.string(),
      result: z.enum(["present", "absent"]),
    })
    .nullable(),
  instruction: z.string().nullable(),
  recorded_on: z.string(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string().nullable(),
})

/** 酒気帯びの有無の確認の版。読んだ識別子と版をSystemの監査に残す。 */
export class AlcoholCheckRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`driver_employee_id` で絞れる。本文では検索しない。 */
  list(
    query: Readonly<{
      id?: string
      driverEmployeeId?: string
      retentionBefore?: string
      manager?: Readonly<{ employeeId: string; date: string }>
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const filter = query.driverEmployeeId
    const page = omitKeys(query, ["driverEmployeeId", "retentionBefore", "manager"])
    const driver = sql`json_extract(current.snapshot_json,'$.driver_employee_id')`
    const day = sql`json_extract(current.snapshot_json,'$.recorded_on')`

    const expired = query.retentionBefore
      ? DrivingRetentionValue.periods("alcohol_check").map((period) =>
          and(
            period.starts_on ? sql`${day} >= ${period.starts_on}` : undefined,
            period.ends_on ? sql`${day} <= ${period.ends_on}` : undefined,
            sql`date(${day},${`+${period.years} years`}) < ${query.retentionBefore}`,
          ),
        )
      : null

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          filter === undefined ? undefined : sql`${driver}=${filter}`,
          query.manager
            ? or(
                sql`${driver}=${query.manager.employeeId}`,
                DrivingManagerRepository.activeOn(query.manager.employeeId, query.manager.date),
              )
            : undefined,
          expired ? (or(...expired) ?? sql`0`) : undefined,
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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return AlcoholCheckEntity.from(
      new AlcoholCheckChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
