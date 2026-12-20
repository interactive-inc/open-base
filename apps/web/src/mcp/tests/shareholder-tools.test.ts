import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { shareholderCases } from "@/mcp/tests/cases/shareholder"

testToolCases(
  "株式の種類、名簿の記載と結び付け、異動、ある日の名簿、閲覧と謄写の請求の操作を株主名簿のAPIに渡す",
  shareholderCases,
)
