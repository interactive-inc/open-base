import { ShiftMonthValue } from "@open-base/core/attendance/shift/domain/values/shift-month.value"
import { groupBy } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { shiftCatalogRevisions as shifts } from "@open-base/core/database/schema/attendance/shift"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  from: string
  to: string
  employeeId?: string
  weekStart?: number
  holiday?: number
}>

const rowSchema = z.strictObject({
  employee_id: z.string(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  ends_at: z.iso.datetime().nullable(),
  id: z.string(),
  revision: z.number().int().positive(),
  status: z.enum(["working", "break", "recorded", "closed", "missing"]),
  pending: z.enum(["correct", "void", "close"]).nullable(),
  worked_ms: z.number().int().nullable(),
  blocker_id: z.string().nullable(),
  blocker_revision: z.number().int().nullable(),
})

type Row = z.infer<typeof rowSchema>

/** 予定と同じバッチで読み、未退勤が重なる勤務を別に数える。認可と開示の記録は入口で行う。 */
export class ReadShiftMonthTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props) {
    const start = props.from + "-01"

    const first =
      props.weekStart === undefined
        ? start
        : new Date(Date.parse(start) - 6 * 86400000).toISOString().slice(0, 10)

    return toD1Statement(
      this.c.env.DB,
      sql`WITH unended AS (
        SELECT json_extract(p.snapshot_json,'$.employee_id') AS employee_id,
          min(json_extract(p.snapshot_json,'$.starts_at')) AS starts_at, p.record_id, p.revision
        FROM ${shifts} p
        WHERE json_extract(p.snapshot_json,'$.status') IN ('working','break')
          AND p.revision=(SELECT max(revision) FROM ${shifts} WHERE record_id=p.record_id)
          ${props.employeeId === undefined ? sql`` : sql`AND json_extract(p.snapshot_json,'$.employee_id')=${props.employeeId}`}
        GROUP BY json_extract(p.snapshot_json,'$.employee_id')
      )
      SELECT s.record_id AS id, s.revision,
        json_extract(s.snapshot_json,'$.employee_id') AS employee_id,
        json_extract(s.snapshot_json,'$.business_date') AS business_date,
        json_extract(s.snapshot_json,'$.time_zone') AS time_zone,
        json_extract(s.snapshot_json,'$.ends_at') AS ends_at,
        json_extract(s.snapshot_json,'$.status') AS status,
        json_extract(s.snapshot_json,'$.pending.action') AS pending,
        json_extract(s.snapshot_json,'$.worked_ms') AS worked_ms,
        u.record_id AS blocker_id, u.revision AS blocker_revision
      FROM ${shifts} s
      LEFT JOIN unended u ON u.employee_id=json_extract(s.snapshot_json,'$.employee_id')
        AND u.starts_at<json_extract(s.snapshot_json,'$.starts_at')
      WHERE json_extract(s.snapshot_json,'$.business_date') BETWEEN ${first} AND ${props.to + "-31"}
        AND json_extract(s.snapshot_json,'$.status')<>'void'
        AND s.revision=(SELECT max(revision) FROM ${shifts} WHERE record_id=s.record_id)
        ${props.employeeId === undefined ? sql`` : sql`AND json_extract(s.snapshot_json,'$.employee_id')=${props.employeeId}`}
      ORDER BY business_date, s.record_id`,
    )
  }

  read(results: unknown, today: string, range: Props) {
    const rows = z.array(rowSchema).parse(results)
    const months = groupBy(rows, (row) => `${row.employee_id}:${row.business_date.slice(0, 7)}`)
    const totals = []

    for (const group of months.values()) {
      const month = group[0]!.business_date.slice(0, 7)

      if (month < range.from) {
        continue
      }

      const first = Date.parse(month + "-01")

      const prior = new Date(
        first - ((new Date(first).getUTCDay() - (range.weekStart ?? 0) + 7) % 7) * 86400000,
      )
        .toISOString()
        .slice(0, 10)

      const previous = months.get(`${group[0]!.employee_id}:${prior.slice(0, 7)}`)

      const carry =
        range.weekStart === undefined || previous === group
          ? []
          : (previous ?? []).filter((row) => row.business_date >= prior)

      totals.push(this.total(group, today, month, carry, range))
    }

    return totals
  }

  /** 予定日に対応する打刻がなく休暇でも補えない場合も、閾値未満とは判定しない。 */
  assessHealth(
    actual:
      | Readonly<{
          health_issues: readonly string[]
          health_recorded: ShiftMonthValue["totals"] | null
          health_closed: ShiftMonthValue["totals"] | null
        }>
      | undefined,
    missingDates: number,
  ) {
    const issues = actual ? [...actual.health_issues] : ["no_shifts"]

    if (missingDates) {
      issues.push("missing_schedule_punch")
    }

    const sources = {
      health_issues: issues,
      health_recorded: actual?.health_recorded ?? null,
      health_closed: actual?.health_closed ?? null,
    }

    if (issues.length === 0 && actual?.health_closed) {
      return {
        ...sources,
        health_complete: true as const,
        health_excess_ms: actual.health_closed.health_excess_ms,
        health_over_80h: actual.health_closed.health_over_80h,
      }
    }

    return {
      ...sources,
      health_complete: false as const,
      health_excess_ms: null,
      health_over_80h: actual?.health_recorded?.health_over_80h ? true : null,
    }
  }

  private total(rows: Row[], today: string, month: string, carry: Row[], range: Props) {
    const days = new Map<string, number>()
    const closed = new Map<string, number>()
    const issues = new Set<string>()

    if (month >= today.slice(0, 7)) {
      issues.add("month_open")
    }

    const unclosed = new Set<string>()
    let missing = 0

    for (const row of rows) {
      if (row.blocker_id) {
        issues.add("held")
      }

      if (row.pending) {
        issues.add("pending")
      }

      if (row.status !== "closed" || row.worked_ms === null) {
        issues.add(row.status === "recorded" ? "unclosed" : "missing_punch")
      } else if (!row.blocker_id && !row.pending) {
        closed.set(row.business_date, (closed.get(row.business_date) ?? 0) + row.worked_ms)
      }

      if (row.status === "recorded") {
        unclosed.add(row.business_date)
      }

      if (
        row.status === "missing" ||
        ((row.status === "working" || row.status === "break") && row.business_date < today)
      ) {
        missing++
      }
    }

    for (const row of [...carry, ...rows]) {
      if (!row.blocker_id && row.worked_ms !== null) {
        days.set(row.business_date, (days.get(row.business_date) ?? 0) + row.worked_ms)
      }
    }

    const value = new ShiftMonthValue({ month, daily: days })
    const recorded = value.totals
    const confirmed = new ShiftMonthValue({ month, daily: closed }).totals

    const assessment = this.assessHealth(
      {
        health_issues: [...issues],
        health_recorded: recorded.days ? recorded : null,
        health_closed: confirmed.days ? confirmed : null,
      },
      0,
    )

    return {
      employee_id: rows[0]!.employee_id,
      month,
      ...recorded,
      ...assessment,
      standard_week:
        range.weekStart === undefined || range.holiday === undefined
          ? null
          : {
              ...value.standardWeek(range.weekStart, range.holiday),
              basis: "business_date" as const,
              holiday_review: this.holidayReview([...carry, ...rows], range.holiday),
              previous_shifts: carry.map((row) => ({ id: row.id, revision: row.revision })),
            },
      unclosed_count: unclosed.size,
      missing_count: missing,
      overlap_count: rows.filter((row) => row.blocker_id).length,
      close_waiting_count: rows.filter((row) => row.pending === "close").length,
      correction_waiting_count: rows.filter((row) => row.pending === "correct").length,
      void_waiting_count: rows.filter((row) => row.pending === "void").length,
      shifts: rows.map((row) => ({
        id: row.id,
        revision: row.revision,
        business_date: row.business_date,
        pending: row.pending,
        status: row.status,
        held: Boolean(row.blocker_id),
        blocked_by:
          row.blocker_id && row.blocker_revision
            ? { id: row.blocker_id, revision: row.blocker_revision }
            : null,
      })),
    }
  }

  private holidayReview(rows: Row[], holiday: number) {
    return rows.flatMap((row) => {
      if (row.blocker_id || row.worked_ms === null || !row.ends_at) {
        return []
      }

      const boundary = ShiftMonthValue.holidayBoundary(
        row.business_date,
        row.ends_at,
        row.time_zone,
        holiday,
      )

      return boundary ? [{ id: row.id, revision: row.revision, boundary }] : []
    })
  }
}
