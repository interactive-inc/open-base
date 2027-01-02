import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { profitabilityCases } from "@/mcp/tests/cases/profitability"

testToolCases("採算の操作を採算のAPIに渡す", profitabilityCases)
