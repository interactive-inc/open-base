import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingManagerRevisions as records } from "@open-base/core/database/schema/safety/driving"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_manager" }

/** 保存した版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  role: z.enum(["manager", "deputy"]),
  employee_id: z.string(),
  home_base: z.string(),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  appointment_notice: z
    .strictObject({
      notified_on: z.string(),
      reference: z.string(),
    })
    .nullable(),
  dismissal_notice: z
    .strictObject({
      notified_on: z.string(),
      reference: z.string(),
    })
    .nullable(),
  status: z.enum(["designated", "voided"]),
  reason: z.string().nullable(),
})

/** 安全運転管理者と副安全運転管理者の選任の版。読んだ識別子と版をSystemの監査に残す。 */
export class DrivingManagerRepository {
  constructor(private readonly c: Context) {}

  /** 指定日の選任を読み書きと同じ文でも確かめる。 */
  static activeOn(employeeId: string, date: string) {
    return sql`EXISTS (SELECT 1 FROM ${records} current
      WHERE json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}
        AND json_extract(current.snapshot_json, '$.status') = 'designated'
        AND json_extract(current.snapshot_json, '$.starts_on') <= ${date}
        AND coalesce(json_extract(current.snapshot_json, '$.ends_on'), ${date}) >= ${date}
        AND current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id))`
  }

  /** 最新の版か、一つの記録のすべての版を一覧する。`employee_id` で絞れる。本文では検索しない。 */
  async list(
    query: Readonly<{
      id?: string
      employeeId?: string
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const filter = query.employeeId
    const page = omitKeys(query, ["employeeId"])

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope:
          filter === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.employee_id') = ${filter}`,
      },
      page,
    )

    return rows.map((row) => {
      const manager = DrivingManagerEntity.from(
        new DrivingManagerChangeValue({
          id: row.id,
          expected_revision: row.revision - 1,
          role: row.role,
          employee_id: row.employee_id,
          home_base: row.home_base,
          starts_on: row.starts_on,
          ends_on: row.ends_on,
          appointment_notice: row.appointment_notice,
          dismissal_notice: row.dismissal_notice,
          status: row.status,
          reason: row.reason,
        }),
      )

      return {
        ...row,
        /** 公安委員会への届出の期限の目安。届け出たかは判定しない。 */
        appointment_notice_due_on: manager.appointmentNoticeDueOn,
        dismissal_notice_due_on: manager.dismissalNoticeDueOn,
      }
    })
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

  save(record: DrivingManagerEntity, key: string) {
    const command = {
      id: record.id,
      expected_revision: record.baseRevision,
      role: record.role,
      employee_id: record.employeeId,
      home_base: record.homeBase,
      starts_on: record.startsOn,
      ends_on: record.endsOn,
      appointment_notice: record.appointmentNotice,
      dismissal_notice: record.dismissalNotice,
      status: record.status,
      reason: record.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return DrivingManagerEntity.from(
      new DrivingManagerChangeValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}
