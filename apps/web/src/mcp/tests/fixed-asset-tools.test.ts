import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { fixedAssetCases } from "@/mcp/tests/cases/fixed-asset"

testToolCases("固定資産の台帳、償却、除却と申告の材料の操作を固定資産のAPIに渡す", fixedAssetCases)
