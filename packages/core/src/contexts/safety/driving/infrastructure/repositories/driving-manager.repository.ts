import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sql } from "drizzle-orm"
import { drivingManagerRevisions as records } from "@open-base/core/database/schema/safety/driving/driving"
import type { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: records, target: "driving_manager" }
const parse = (row: { snapshot_json: string }) =>
  DrivingManagerChangeValue.schema.parse(JSON.parse(row.snapshot_json))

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
    return this.c.var.revisions.read<DrivingManagerChangeValue>(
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

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${records.revision}) FROM ${records}
        WHERE ${records.recordId} = ${id}) = ${revision}`,
    )
  }

  save(record: DrivingManagerEntity, key: string, references: readonly D1PreparedStatement[]) {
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
    return this.c.var.revisions.save(storage, { command, key, references })
  }
}
