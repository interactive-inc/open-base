import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import { shiftCatalogRevisions } from "@open-base/core/database/schema/attendance/shift"
import { ShiftEntity } from "@open-base/core/attendance/shift/domain/entities/shift.entity"
import { ShiftChangeValue } from "@open-base/core/attendance/shift/domain/values/shift-change.value"
import { ShiftTimelineValue } from "@open-base/core/attendance/shift/domain/values/shift-timeline.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: shiftCatalogRevisions, target: "shift" }
const instant = z.iso.datetime({ precision: 3 })

const timelineSchema = z.strictObject({
  starts_at: z.string(),
  ends_at: z.string(),
  breaks: z.array(z.strictObject({ start: z.string(), end: z.string() })),
})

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
    action: z.enum([
      "clock_in",
      "break_start",
      "break_end",
      "clock_out",
      "correct",
      "close",
      "void",
      "withdraw",
      "apply",
    ]),
    application_number: z.number().optional(),
    correction: timelineSchema.optional(),
  }),
  starts_at: instant.nullable(),
  ends_at: instant.nullable(),
  status: z.enum(["working", "break", "recorded", "closed", "void", "missing"]),
  breaks: z.array(z.strictObject({ start: instant, end: instant.nullable() })),
  worked_ms: z.number().int().nonnegative().nullable(),
  pending: z
    .strictObject({
      action: z.enum(["correct", "close", "void"]),
      timeline: timelineSchema.nullable(),
    })
    .nullable(),
})

export class ShiftRepository {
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

  save(shift: ShiftEntity, key: string) {
    if (shift.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(shift), key })
  }

  private toRow(shift: ShiftEntity) {
    return {
      id: shift.id,
      expected_revision: shift.version.expected_revision,
      employee_id: shift.employeeId,
      business_date: shift.businessDate,
      time_zone: shift.timeZone,
      approval_payload: shift.approvalPayload,
      command: shift.version,
      starts_at: shift.startsAt,
      ends_at: shift.endsAt,
      status: shift.status,
      breaks: shift.breaks,
      worked_ms: shift.workedMs,
      pending: shift.pending,
    }
  }

  /** 保存したJSONから勤務の版を組み立てる。実働と承認の本文は版から決まるので、食い違う行は断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const shift = new ShiftEntity({
      version: new ShiftChangeValue(row.command),
      employeeId: row.employee_id,
      timeZone: row.time_zone,
      businessDate: row.business_date,
      status: row.status,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      breaks: row.breaks,
      pending: row.pending && {
        action: row.pending.action,
        timeline: row.pending.timeline && new ShiftTimelineValue(row.pending.timeline),
      },
    })

    if (
      shift.workedMs !== row.worked_ms ||
      !sameJson(shift.approvalPayload, row.approval_payload)
    ) {
      throw new Error("inconsistent shift")
    }

    return shift
  }
}
