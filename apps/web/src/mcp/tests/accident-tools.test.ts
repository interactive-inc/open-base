import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { accidentCases } from "@/mcp/tests/cases/accident"

testToolCases("労働災害の記録の操作を労働災害のAPIに渡す", accidentCases)
