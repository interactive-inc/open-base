import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { connectorCases } from "@/mcp/tests/cases/connectors"

testToolCases("MCP connector and delivery tools send the expected API requests", connectorCases)
