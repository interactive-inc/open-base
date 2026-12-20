import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { inquiryCases } from "@/mcp/tests/cases/inquiry"

testToolCases(
  "問い合わせと経過、結び付け、ハラスメントの事案、開示と消去の操作を問い合わせのAPIに渡す",
  inquiryCases,
)
