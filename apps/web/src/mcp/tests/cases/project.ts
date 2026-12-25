import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
export const projectCases: ToolCase[] = [
  {
    tool: "project_records",
    args: { kind: "effort", employee_id: "employee:1", from: "2027-04-01", to: "2027-04-30" },
    method: "GET",
    path: "/work/projects",
    query: { kind: "effort", employee_id: "employee:1", from: "2027-04-01", to: "2027-04-30" },
  },
  {
    tool: "project_delete",
    args: { kind: "effort", id, expected_revision: 2 },
    method: "DELETE",
    path: `/work/projects/${id}`,
    query: { kind: "effort", expected_revision: "2" },
  },
]
