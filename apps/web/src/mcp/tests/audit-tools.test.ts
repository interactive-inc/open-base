import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { auditCases } from "@/mcp/tests/cases/audit"

testToolCases("MCP audit tools send the expected API requests", auditCases)
