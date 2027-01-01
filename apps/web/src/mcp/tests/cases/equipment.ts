import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const record = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  tag: "UNIT-1",
  kind: "equipment",
  action: "register",
  name: "Display",
  location: "Office",
  holder_id: null,
  due_on: null,
  reason: "New",
}
const key = crypto.randomUUID()
const path = "/asset/equipment"
export const equipmentCases: ToolCase[] = [
  {
    tool: "list_equipment",
    args: { id: record.id },
    method: "GET",
    path,
    query: { id: record.id },
  },
  {
    tool: "save_equipment",
    args: { idempotency_key: key, record },
    method: "POST",
    path,
    body: record,
    headers: { "idempotency-key": key },
  },
]

const checked = {
  ...record,
  expected_revision: 1,
  action: "inspect",
  inspection: { on: "2027-04-01", result: "missing", note: null },
}
equipmentCases.push(
  {
    tool: "list_equipment",
    args: { inspection_result: "missing", not_inspected_since: "2027-05-01" },
    method: "GET",
    path,
    query: { inspection_result: "missing", not_inspected_since: "2027-05-01" },
  },
  {
    tool: "save_equipment",
    args: { idempotency_key: key, record: checked },
    method: "POST",
    path,
    body: checked,
    headers: { "idempotency-key": key },
  },
)

const lent = {
  ...record,
  expected_revision: 1,
  location: null,
  action: "lend",
  holder_id: crypto.randomUUID(),
}
equipmentCases.push({
  tool: "save_equipment",
  args: { idempotency_key: key, record: lent },
  method: "POST",
  path,
  body: lent,
  headers: { "idempotency-key": key },
})

const slot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  facility_id: crypto.randomUUID(),
  starts_at: "2099-01-01T09:00:00.000Z",
  ends_at: "2099-01-01T10:00:00.000Z",
  reason: "Meeting",
  status: "reserved",
}
const bookingPath = "/asset/bookings"
equipmentCases.push(
  {
    tool: "list_facility_bookings",
    args: { id: slot.id },
    method: "GET",
    path: bookingPath,
    query: { id: slot.id },
  },
  {
    tool: "save_facility_booking",
    args: { idempotency_key: key, record: slot },
    method: "POST",
    path: bookingPath,
    body: slot,
    headers: { "idempotency-key": key },
  },
)
equipmentCases.push(
  {
    tool: "delete_equipment",
    args: { id: record.id, expected_revision: 3 },
    method: "DELETE",
    path: `${path}/${record.id}`,
    query: { expected_revision: "3" },
  },
  {
    tool: "delete_facility_booking",
    args: { id: slot.id, expected_revision: 1 },
    method: "DELETE",
    path: `${bookingPath}/${slot.id}`,
    query: { expected_revision: "1" },
  },
)
