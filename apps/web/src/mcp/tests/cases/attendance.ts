import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const interval = { starts_at: "2099-01-02T00:00:00.000Z", ends_at: "2099-01-02T09:00:00.000Z" }
export const attendanceCases: ToolCase[] = []
for (const [listTool, saveTool, path, details] of [
  ["list_shifts", "save_shift", "/attendance/shifts", { action: "clock_in" }],
  [
    "list_work_schedules",
    "save_work_schedule",
    "/attendance/schedules",
    { action: "plan", ...interval },
  ],
  [
    "list_leave_records",
    "save_leave_record",
    "/attendance/leave",
    { action: "notify", category: "annual", ...interval },
  ],
] as const) {
  const record = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record", ...details }
  const key = crypto.randomUUID()
  attendanceCases.push(
    {
      tool: listTool,
      args: { id: record.id },
      method: "GET",
      path,
      query: { id: record.id },
    },
    {
      tool: saveTool,
      args: { idempotency_key: key, record },
      method: "POST",
      path,
      body: record,
      headers: { "idempotency-key": key },
    },
  )
}

const key = crypto.randomUUID()
const preview = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  action: "cancel",
  ...interval,
  reason: "Duplicate",
  preview_correction: true,
}
attendanceCases.push({
  tool: "save_work_schedule",
  args: { idempotency_key: key, record: preview },
  method: "POST",
  path: "/attendance/schedules",
  body: preview,
  headers: { "idempotency-key": key },
  rejectedArgs: [{ idempotency_key: key, record: { ...preview, application_number: 1 } }],
})
const grant = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  employee_id: "EMP-001",
  annual_basis: { kind: "additional", base_date: "2025-01-01" },
  unit: "day",
  category: "annual",
  amount: 10,
  granted_on: "2025-01-01",
  expires_on: "2025-12-31",
  carryover: { limit: 5, expires_on: "2026-12-31" },
  policy_version: "2025",
  reference: "rules",
}
attendanceCases.push(
  {
    tool: "list_leave_grants",
    args: { on: "2026-01-01" },
    method: "GET",
    path: "/attendance/leave/grants",
    query: { on: "2026-01-01" },
  },
  {
    tool: "save_leave_grant",
    args: { record: grant, idempotency_key: key },
    method: "POST",
    path: "/attendance/leave/grants",
    body: grant,
    headers: { "idempotency-key": key },
    rejectedArgs: [
      { record: { ...grant, amount: 0.1 }, idempotency_key: key },
      { record: { ...grant, expires_on: "2024-12-31" }, idempotency_key: key },
    ],
  },
)

const month = {
  include_agreement: "true",
  from: "2099-01",
  to: "2099-02",
  cursor: "EMP-001:2099-02",
}
attendanceCases.push({
  tool: "get_attendance_totals",
  args: month,
  method: "GET",
  path: "/attendance/totals",
  query: month,
  rejectedArgs: [{ ...month, cursor: "invalid" }],
})

const retired = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  retired_employee_id: "EMP-001",
  reason: "照合",
  reference: "evidence",
  action: "take",
  category: "annual",
  ...interval,
}
attendanceCases.push(
  {
    tool: "list_leave_records",
    args: { employee_id: "EMP-001", register: true, search: "annual" },
    method: "GET",
    path: "/attendance/leave",
    query: { employee_id: "EMP-001", register: "true", search: "annual" },
  },
  {
    tool: "save_leave_record",
    args: { idempotency_key: key, record: retired },
    method: "POST",
    path: "/attendance/leave",
    body: retired,
    headers: { "idempotency-key": key },
    rejectedArgs: [{ idempotency_key: key, record: { ...retired, action: "notify" } }],
  },
)

const notice = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  employee_id: "EMP-001",
  month: "2025-01",
  shifts: [{ id: crypto.randomUUID(), revision: 3 }],
  employee_notice: null,
  physician_provision: null,
  status: "recorded",
  reason: "calculated",
}
attendanceCases.push(
  {
    tool: "list_working_time_notices",
    args: { month: notice.month },
    method: "GET",
    path: "/attendance/shifts/notices",
    query: { month: notice.month },
  },
  {
    tool: "save_working_time_notice",
    args: { record: notice, idempotency_key: key },
    method: "POST",
    path: "/attendance/shifts/notices",
    body: notice,
    headers: { "idempotency-key": key },
  },
)
