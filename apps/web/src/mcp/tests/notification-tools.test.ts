import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { notificationCases } from "@/mcp/tests/cases/notifications"

testToolCases("MCP notification tools send the expected API requests", notificationCases)
