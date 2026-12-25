import { testToolCases } from "@/mcp/tests/support/tool-cases"
import {
  companyAdminCases,
  companySelfCases,
  companyUnitCases,
} from "@/mcp/tests/cases/company-other"

testToolCases("MCP self-service Company tools send the expected API requests", companySelfCases)
testToolCases("MCP Company administration tools send the expected API requests", companyAdminCases)
testToolCases("集まりの操作を会社のAPIに渡す", companyUnitCases)
