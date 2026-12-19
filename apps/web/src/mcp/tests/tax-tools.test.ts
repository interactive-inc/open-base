import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { taxCases } from "@/mcp/tests/cases/tax"

testToolCases("消費税の登録情報、計算、規則の操作を各APIに渡す", taxCases)
