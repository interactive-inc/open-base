import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { cashCases } from "@/mcp/tests/cases/cash"

testToolCases("自社の口座の操作を自社の口座のAPIに渡す", cashCases)
