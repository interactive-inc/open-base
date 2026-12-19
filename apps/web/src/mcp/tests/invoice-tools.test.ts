import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { invoiceCases } from "@/mcp/tests/cases/invoice"

testToolCases("請求書、入金と消し込み、売掛金の操作を各APIに渡す", invoiceCases)
