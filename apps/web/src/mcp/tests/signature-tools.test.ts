import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { signatureCases } from "@/mcp/tests/cases/signature"

testToolCases("署名の操作を署名の記録のAPIに渡す", signatureCases)
