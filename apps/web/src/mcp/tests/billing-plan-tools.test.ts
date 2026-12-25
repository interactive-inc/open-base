import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { billingPlanCases } from "@/mcp/tests/cases/billing-plan"

testToolCases("請求の予定の操作を請求の予定のAPIに渡す", billingPlanCases)
