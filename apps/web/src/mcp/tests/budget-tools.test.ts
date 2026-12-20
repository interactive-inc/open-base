import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { budgetCases } from "@/mcp/tests/cases/budget"

testToolCases("予算と予実の操作を予算のAPIに渡す", budgetCases)
