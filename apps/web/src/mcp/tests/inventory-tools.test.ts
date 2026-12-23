import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { inventoryCases } from "@/mcp/tests/cases/inventory"

testToolCases("在庫の操作を在庫のAPIに渡す", inventoryCases)
