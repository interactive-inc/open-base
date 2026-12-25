import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { creditLimitCases } from "@/mcp/tests/cases/credit-limit"

testToolCases("限度額の操作を限度額のAPIに渡す", creditLimitCases)
