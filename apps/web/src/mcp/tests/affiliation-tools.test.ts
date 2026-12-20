import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { affiliationCases } from "@/mcp/tests/cases/affiliation"

testToolCases("所属と決裁の流れでの役割とメモの操作を所属のAPIに渡す", affiliationCases)
