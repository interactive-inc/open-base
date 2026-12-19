import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { workItemCases } from "@/mcp/tests/cases/tasks"

testToolCases(
  "MCP work item tools send the expected API requests and require step-up for decisions",
  workItemCases,
)
