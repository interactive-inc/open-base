import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { applicationCases } from "@/mcp/tests/cases/applications"

testToolCases(
  "MCP application tools send the expected API requests and never decide",
  applicationCases,
)
