import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { commerceCases } from "@/mcp/tests/cases/commerce"

testToolCases("商取引の一覧と登録を対応するAPIへ送る", commerceCases)
