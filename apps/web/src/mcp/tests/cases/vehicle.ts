import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const key = crypto.randomUUID()
const vehicle = {
  id,
  expected_revision: 0,
  registration_number: "Example 1",
  kind: "automobile",
  name: "Example van",
  capacity: 5,
  home_base: "Head office",
  holding: "owned",
  holding_reference: null,
  inspection_expires_on: "2028-03-31",
  compulsory_insurance_expires_on: null,
  voluntary_insurance_expires_on: null,
  status: "in_service",
  effective_on: "2027-04-01",
  reason: null,
}

export const vehicleCases: ToolCase[] = [
  {
    tool: "vehicle_records",
    args: { search: "van", expires_by: "2028-03-31", limit: 10 },
    method: "GET",
    path: "/asset/vehicles",
    query: { search: "van", expires_by: "2028-03-31", limit: "10" },
  },
  {
    tool: "vehicle_save",
    args: { idempotency_key: key, record: vehicle },
    method: "POST",
    path: "/asset/vehicles",
    body: vehicle,
    headers: { "idempotency-key": key },
  },
  {
    tool: "vehicle_delete",
    args: { id, expected_revision: 2 },
    method: "DELETE",
    path: `/asset/vehicles/${id}`,
    query: { expected_revision: "2" },
  },
]
