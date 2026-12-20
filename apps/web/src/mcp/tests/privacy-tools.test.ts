import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { privacyCases } from "@/mcp/tests/cases/privacy"

testToolCases(
  "個人情報の請求、本人確認、対応、開示、消去の引き渡し、提供の記録、公表事項の操作を請求のAPIに渡す",
  privacyCases,
)
