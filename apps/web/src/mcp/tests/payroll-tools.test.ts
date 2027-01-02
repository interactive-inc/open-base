import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { payrollCases } from "@/mcp/tests/cases/payroll"

testToolCases("給与の結果の操作を給与の結果のAPIに渡す", payrollCases)
