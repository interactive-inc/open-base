import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { recruitmentCases } from "@/mcp/tests/cases/recruitment"

testToolCases("採用の求人、応募、消去の操作を各APIに渡す", recruitmentCases)
