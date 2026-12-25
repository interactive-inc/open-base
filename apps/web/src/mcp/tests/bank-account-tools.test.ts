import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { bankAccountCases } from "@/mcp/tests/cases/bank-account"

testToolCases("口座の操作を口座のAPIに渡す", bankAccountCases)
