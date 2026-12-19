import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { salesCases } from "@/mcp/tests/cases/sales"

testToolCases("営業の一覧と登録を対応するAPIへ送る", salesCases)
