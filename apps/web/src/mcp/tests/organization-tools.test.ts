import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { organizationCases } from "@/mcp/tests/cases/organization"

testToolCases("社外の組織、部署、組織図、メモの操作を組織のAPIに渡す", organizationCases)
