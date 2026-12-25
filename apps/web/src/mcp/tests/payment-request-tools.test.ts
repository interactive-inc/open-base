import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { paymentRequestCases } from "@/mcp/tests/cases/payment-request"

testToolCases("支払依頼の操作を支払依頼のAPIに渡す", paymentRequestCases)
