import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const project = {
  id,
  kind: "project",
  expected_revision: 1,
  name: "Website renewal",
  customer_id: crypto.randomUUID(),
  offering_id: null,
  opportunity_id: crypto.randomUUID(),
  owner_employee_id: crypto.randomUUID(),
  member_employee_ids: [crypto.randomUUID()],
  description: "",
  status: "completed",
  starts_on: "2027-01-01",
  due_on: "2027-03-31",
  completed_on: "2027-04-01",
  planned_minutes: null,
  remaining_minutes: null,
  work_items: [],
}
const handover = {
  action: "transfer",
  id,
  expected_revision: 1,
  owner_employee_id: project.owner_employee_id,
  successor_employee_id: crypto.randomUUID(),
  reason: "New project owner",
}
export const projectCases: ToolCase[] = [
  {
    tool: "hand_over_client_project",
    args: { idempotency_key: id, step_up_token: stepUp, command: handover },
    method: "POST",
    path: "/work/projects/handovers",
    body: handover,
    headers: { "idempotency-key": id, "x-system-step-up": stepUp },
  },
  {
    tool: "list_client_project_records",
    args: { kind: "effort", employee_id: "employee:1", from: "2027-04-01", to: "2027-04-30" },
    method: "GET",
    path: "/work/projects",
    query: { kind: "effort", employee_id: "employee:1", from: "2027-04-01", to: "2027-04-30" },
  },
  {
    tool: "list_client_project_records",
    args: { kind: "project", opportunity_id: project.opportunity_id },
    method: "GET",
    path: "/work/projects",
    query: { kind: "project", opportunity_id: project.opportunity_id },
  },
  {
    tool: "list_client_project_records",
    args: {
      kind: "project",
      status: ["planned", "active"],
      ids: [project.id, project.customer_id],
    },
    method: "GET",
    path: "/work/projects",
    query: {
      kind: "project",
      status: ["planned", "active"],
      ids: [project.id, project.customer_id],
    },
  },
  {
    tool: "save_client_project_records",
    args: { idempotency_key: id, record: project },
    method: "POST",
    path: "/work/projects",
    body: project,
    headers: { "idempotency-key": id },
  },
  {
    tool: "delete_client_project_record",
    args: { kind: "effort", id, expected_revision: 2 },
    method: "DELETE",
    path: `/work/projects/${id}`,
    query: { kind: "effort", expected_revision: "2" },
  },
]
