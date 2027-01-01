import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()

export const healthCases: ToolCase[] = [
  {
    tool: "list_health_information_designations",
    args: { id, history: true },
    method: "GET",
    path: "/safety/health/designations",
    query: { id, history: "true" },
  },
]
