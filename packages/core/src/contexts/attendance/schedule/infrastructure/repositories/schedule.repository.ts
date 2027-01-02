import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import { scheduleCatalogRevisions } from "@open-base/core/database/schema/attendance/schedule"
import { ScheduleEntity } from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"
import { ScheduleChangeValue } from "@open-base/core/attendance/schedule/domain/values/schedule-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: scheduleCatalogRevisions, target: "schedule" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.string().regex(/^\S{1,128}$/),
  business_date: z.iso.date(),
  time_zone: z.string(),
  approval_payload: z.strictObject({ attendance_record: z.string() }).nullable(),
  command: z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string(),
    action: z.enum(["plan", "overtime", "cancel", "apply"]),
    starts_at: z.string(),
    ends_at: z.string(),
    application_number: z.number().optional(),
  }),
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
  status: z.enum(["planned", "requested", "approved", "cancelled"]),
})

export class ScheduleRepository {
  constructor(private readonly c: Context) {}

  /**
   * 本人の記録を一覧する。`everyone` を渡したときだけ全員の記録を返し、従業員と業務日（両端を含む）で絞れる。全員を読む
   * 権限は入口が確かめる。
   */
  list(
    query: CatalogQuery &
      Readonly<{ everyone: boolean; employeeId?: string; from?: string; to?: string }>,
  ) {
    const employeeId = query.everyone ? query.employeeId : this.c.var.revisions.employeeId

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.business_date')=${search}`,
        scope: and(
          employeeId === undefined
            ? undefined
            : sql`json_extract(snapshot_json,'$.employee_id')=${employeeId}`,
          query.from === undefined
            ? undefined
            : sql`json_extract(snapshot_json,'$.business_date')>=${query.from}`,
          query.to === undefined
            ? undefined
            : sql`json_extract(snapshot_json,'$.business_date')<=${query.to}`,
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => this.restore(value),
    )

    return {
      replay: loaded.replay?.snapshot ?? null,
      latest: loaded.previous,
      recordedAt: loaded.recordedAt ?? null,
    }
  }

  save(schedule: ScheduleEntity, key: string) {
    if (schedule.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(schedule), key })
  }

  private toRow(schedule: ScheduleEntity): z.infer<typeof rowSchema> {
    return {
      id: schedule.id,
      expected_revision: schedule.version.expected_revision,
      employee_id: schedule.employeeId,
      business_date: schedule.businessDate,
      time_zone: schedule.timeZone,
      approval_payload: schedule.approvalPayload,
      command: schedule.version,
      starts_at: schedule.version.starts_at,
      ends_at: schedule.version.ends_at,
      status: schedule.status,
    }
  }

  /** 保存したJSONから予定の版を組み立てる。状態、業務日、承認の本文は版から決まるので、食い違う行は断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const schedule = new ScheduleEntity({
      version: new ScheduleChangeValue(row.command),
      employeeId: row.employee_id,
      timeZone: row.time_zone,
    })

    if (
      schedule.status !== row.status ||
      schedule.businessDate !== row.business_date ||
      !sameJson(schedule.approvalPayload, row.approval_payload)
    ) {
      throw new Error("inconsistent schedule")
    }

    return schedule
  }
}
