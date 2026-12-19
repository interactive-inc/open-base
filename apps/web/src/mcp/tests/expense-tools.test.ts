import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { expenseCases } from "@/mcp/tests/cases/expense"

testToolCases("立て替えた経費と証憑の操作を経費のAPIに渡す", expenseCases)
