import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { iamCases } from "@/mcp/tests/cases/iam"

testToolCases("MCP role, permission and principal tools send the expected API requests", iamCases)
