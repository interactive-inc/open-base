import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { companyRecordCases } from "@/mcp/tests/cases/company-records"

testToolCases(
  "MCP Company record tools send organization, if-match and idempotency headers",
  companyRecordCases,
)
