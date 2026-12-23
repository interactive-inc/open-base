import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()

export const healthCases: ToolCase[] = [
  {
    tool: "health_designation_records",
    args: { id, history: true },
    method: "GET",
    path: "/safety/health/designations",
    query: { id, history: "true" },
  },
]
