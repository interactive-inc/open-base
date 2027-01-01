import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const key = crypto.randomUUID()
const employee = crypto.randomUUID()
const vehicle = crypto.randomUUID()
const detectorId = crypto.randomUUID()
const base = { id, expected_revision: 0, reason: null }
const manager = {
  ...base,
  role: "manager",
  employee_id: employee,
  home_base: "Head office",
  starts_on: "2027-04-01",
  ends_on: null,
  appointment_notice: null,
  dismissal_notice: null,
  status: "designated",
}
const detector = { ...base, label: "Example 1", home_base: "Head office", status: "in_use" }
const maintenance = {
  ...base,
  detector_id: detectorId,
  performed_on: "2027-04-01",
  performer_employee_id: employee,
  kind: "operation_check",
  result: "working",
  note: null,
  recorded_on: "2027-04-01",
  status: "recorded",
}
const check = {
  ...base,
  phase: "before",
  driver_employee_id: employee,
  checker_employee_id: crypto.randomUUID(),
  vehicle_id: vehicle,
  checked_at: "2027-04-01T08:00:00+09:00",
  observation: { method: "in_person", note: null },
  detector: { detector_id: detectorId, result: "absent" },
  instruction: null,
  recorded_on: "2027-04-01",
  status: "recorded",
}
const log = {
  ...base,
  driver_employee_id: employee,
  vehicle_id: vehicle,
  started_at: "2027-04-01T09:00:00+09:00",
  ended_at: "2027-04-01T10:00:00+09:00",
  distance_km: 12.5,
  note: null,
  recorded_on: "2027-04-01",
  status: "recorded",
}

const plan = {
  ...base,
  kind: "plan",
  vehicle_id: vehicle,
  driver_employee_id: employee,
  relief_driver_employee_id: null,
  started_at: log.started_at,
  ended_at: log.ended_at,
  recorded_on: log.recorded_on,
  status: "recorded",
  route: "Office to warehouse",
}

export const drivingCases: ToolCase[] = [
  {
    tool: "list_driving_activities",
    args: { kind: "plan" },
    method: "GET",
    path: "/safety/driving/activities",
    query: { kind: "plan" },
  },
  {
    tool: "save_driving_activity",
    args: { idempotency_key: key, record: plan },
    method: "POST",
    path: "/safety/driving/activities",
    body: plan,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_safe_driving_managers",
    args: { employee_id: employee },
    method: "GET",
    path: "/safety/driving/managers",
    query: { employee_id: employee },
  },
  {
    tool: "save_safe_driving_manager",
    args: { idempotency_key: key, record: manager },
    method: "POST",
    path: "/safety/driving/managers",
    body: manager,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_alcohol_detectors",
    args: { home_base: "Head office" },
    method: "GET",
    path: "/safety/driving/detectors",
    query: { home_base: "Head office" },
  },
  {
    tool: "save_alcohol_detector",
    args: { idempotency_key: key, record: detector },
    method: "POST",
    path: "/safety/driving/detectors",
    body: detector,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_alcohol_detector_maintenance_records",
    args: { detector_id: detectorId },
    method: "GET",
    path: "/safety/driving/maintenances",
    query: { detector_id: detectorId },
  },
  {
    tool: "save_alcohol_detector_maintenance_record",
    args: { idempotency_key: key, record: maintenance },
    method: "POST",
    path: "/safety/driving/maintenances",
    body: maintenance,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_driver_alcohol_checks",
    args: { driver_employee_id: employee, retention_ended_before: "2026-04-01" },
    method: "GET",
    path: "/safety/driving/alcohol-checks",
    query: { driver_employee_id: employee, retention_ended_before: "2026-04-01" },
  },
  {
    tool: "save_driver_alcohol_check",
    args: { idempotency_key: key, record: check },
    method: "POST",
    path: "/safety/driving/alcohol-checks",
    body: check,
    headers: { "idempotency-key": key },
  },
  {
    tool: "list_driving_logs",
    args: { vehicle_id: vehicle, missing_check: "before", limit: 10 },
    method: "GET",
    path: "/safety/driving/logs",
    query: { vehicle_id: vehicle, missing_check: "before", limit: "10" },
  },
  {
    tool: "save_driving_log",
    args: { idempotency_key: key, record: log },
    method: "POST",
    path: "/safety/driving/logs",
    body: log,
    headers: { "idempotency-key": key },
  },
]
