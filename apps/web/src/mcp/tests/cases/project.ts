import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
export const projectCases: ToolCase[] = [
  {
    tool: "project_delete",
    args: { kind: "effort", id, expected_revision: 2 },
    method: "DELETE",
    path: `/work/projects/${id}`,
    query: { kind: "effort", expected_revision: "2" },
  },
]
