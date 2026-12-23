import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { attachmentCases, recordCases } from "@/mcp/tests/cases/attachments-records"

testToolCases("MCP attachment tools send the expected API requests", attachmentCases)
testToolCases("MCP erasure and proposal tools send the expected API requests", recordCases)
