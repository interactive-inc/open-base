import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { z } from "zod"
import { calendarDate } from "@open-base/core/lib/text/calendar-date"
import {
  shiftCommandSchema,
  timelineSchema,
  type ShiftCommand,
} from "@open-base/core/attendance/shift/domain/shift-command"

const instant = z.iso.datetime({ precision: 3 })
export const shiftSnapshotSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  business_date: z.iso.date(),
  time_zone: z.string(),
  approval_payload: z.strictObject({ attendance_record: z.string() }).nullable(),
  command: shiftCommandSchema,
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
export type ShiftSnapshot = z.infer<typeof shiftSnapshotSchema>

function duration(start: string, end: string, breaks: ShiftSnapshot["breaks"]) {
  if (start >= end) return null
  let cursor = start
  let total = Date.parse(end) - Date.parse(start)
  for (const pause of breaks) {
    if (!pause.end || pause.start < cursor || pause.end <= pause.start || pause.end > end)
      return null
    total -= Date.parse(pause.end) - Date.parse(pause.start)
    cursor = pause.end
  }
  return total > 0 ? total : null
}

export class ShiftEntity {
  private constructor(readonly snapshot: Readonly<ShiftSnapshot>) {}
  static change(
    previous: ShiftSnapshot | null,
    command: ShiftCommand,
    employeeId: string,
    now: Date,
    zone: string,
    approval?: ApprovedSubmission,
  ) {
    if (
      command.action === "apply" &&
      (!previous?.approval_payload ||
        !approval?.matches(command.application_number, previous.approval_payload))
    )
      return null
    const time = now.toISOString()
    const { id, action, expected_revision } = command
    if (
      previous
        ? previous.id !== id ||
          previous.employee_id !== employeeId ||
          previous.expected_revision + 1 !== expected_revision ||
          previous.status === "void"
        : expected_revision !== 0
    )
      return null
    const state: ShiftSnapshot = {
      ...(previous ?? {
        employee_id: employeeId,
        status: "missing",
        starts_at: null,
        ends_at: null,
        worked_ms: null,
        breaks: [],
        pending: null,
        approval_payload: null,
        business_date: calendarDate(command.correction?.starts_at ?? time, zone),
        time_zone: zone,
      }),
      id,
      command,
      expected_revision,
    }
    if (state.pending) {
      if (action === "withdraw") {
        if (state.status === "missing") state.status = "void"
      } else if (action === "apply") {
        const pending = state.pending
        if (pending.action === "void") {
          state.status = "void"
          state.worked_ms = null
        } else {
          const t = pending.timeline
          if (!t) return null
          const worked = duration(t.starts_at, t.ends_at, t.breaks)
          if (worked === null) return null
          Object.assign(state, t, {
            status: "closed",
            worked_ms: worked,
            business_date: calendarDate(t.starts_at, state.time_zone),
          })
        }
      } else return null
      state.pending = null
      state.approval_payload = null
    } else if (action === "correct" || action === "close" || action === "void") {
      if (action === "void" && !previous) return null
      if (action === "close" && (state.status !== "recorded" || !state.starts_at || !state.ends_at))
        return null
      const timeline =
        action === "void"
          ? null
          : (command.correction ??
            timelineSchema.parse({
              starts_at: state.starts_at,
              ends_at: state.ends_at,
              breaks: state.breaks,
            }))
      if (
        timeline &&
        (timeline.ends_at > time ||
          duration(timeline.starts_at, timeline.ends_at, timeline.breaks) === null)
      )
        return null
      state.pending = { action, timeline }
      const record = JSON.stringify({
        type: "shift",
        id,
        revision: expected_revision + 1,
        employee_id: employeeId,
        time_zone: state.time_zone,
        prior: {
          starts_at: state.starts_at,
          ends_at: state.ends_at,
          breaks: state.breaks,
          status: state.status,
        },
        request: state.pending,
        reason: command.reason,
      })
      if (JSON.stringify({ attendance_record: record }).length > 10000) return null
      state.approval_payload = { attendance_record: record }
    } else if (action === "clock_in" && !previous) {
      state.starts_at = time
      state.status = "working"
    } else if (action === "break_start" && state.status === "working" && state.starts_at) {
      if (time <= (state.breaks.at(-1)?.end ?? state.starts_at) || state.breaks.length >= 48)
        return null
      state.breaks = [...state.breaks, { start: time, end: null }]
      state.status = "break"
    } else if (action === "break_end" && state.status === "break") {
      const last = state.breaks.at(-1)
      if (!last || last.end || time <= last.start) return null
      state.breaks = [...state.breaks.slice(0, -1), { start: last.start, end: time }]
      state.status = "working"
    } else if (action === "clock_out" && state.status === "working" && state.starts_at) {
      const worked = duration(state.starts_at, time, state.breaks)
      if (worked === null) return null
      state.ends_at = time
      state.worked_ms = worked
      state.status = "recorded"
    } else return null
    return new ShiftEntity(shiftSnapshotSchema.parse(state))
  }
}
