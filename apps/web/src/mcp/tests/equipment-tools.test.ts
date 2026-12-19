import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { equipmentCases } from "@/mcp/tests/cases/equipment"

testToolCases("備品の一覧と登録を対応するAPIへ送る", equipmentCases)
