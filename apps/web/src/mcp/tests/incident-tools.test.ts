import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { incidentCases } from "@/mcp/tests/cases/incident"

testToolCases(
  "事故の登録と一覧、詳細、経過の追記、報告の要否の判定、報告の記録、期限の通知と期限の近い事故の操作を事故のAPIに渡す",
  incidentCases,
)
