import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { drivingManagerRevisions as records } from "@open-base/core/database/schema/safety/driving"
import type { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_manager" }

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

const reference = text(200)

/** 保存した一つの版。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: revision,
    role: z.enum(["manager", "deputy"]),
    employee_id: id,
    home_base: text(200),
    starts_on: date,
    ends_on: date.nullable(),
    appointment_notice: z
      .strictObject({
        notified_on: date,
        reference,
      })
      .nullable(),
    dismissal_notice: z
      .strictObject({
        notified_on: date,
        reference,
      })
      .nullable(),
    status: z.enum(["designated", "voided"]),
    reason: text(1000).nullable(),
  })
  .refine((value) => value.ends_on === null || value.starts_on <= value.ends_on, {
    message: "ends before start",
    path: ["ends_on"],
  })
  .refine((value) => value.dismissal_notice === null || value.ends_on !== null, {
    message: "dismissal notice without end",
    path: ["dismissal_notice"],
  })

type DrivingManagerRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

/** 安全運転管理者と副安全運転管理者の選任の版。読んだ識別子と版をSystemの監査に残す。 */
export class DrivingManagerRepository {
  constructor(private readonly c: Context) {}

  /** 最新の版か、一つの記録のすべての版を一覧する。`employee_id` で絞れる。本文では検索しない。 */
  list(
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

    return this.c.var.revisions.read<DrivingManagerRecord>(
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

    return row ? { manager: parse(row), revision: row.revision } : null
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
}
