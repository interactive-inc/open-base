import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { resolutionCases } from "@/mcp/tests/cases/resolution"

testToolCases(
  "会議、議題の結果、議事録と署名、決議の省略、定款の定め、閲覧と謄写の請求の操作を株主総会と取締役会のAPIに渡す",
  resolutionCases,
)
