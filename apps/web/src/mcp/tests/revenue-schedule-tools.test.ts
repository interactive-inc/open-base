import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { revenueScheduleCases } from "@/mcp/tests/cases/revenue-schedule"

testToolCases("売上の計上の操作を売上の計上のAPIに渡す", revenueScheduleCases)
