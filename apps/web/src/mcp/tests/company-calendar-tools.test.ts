import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { companyCalendarCases } from "@/mcp/tests/cases/company-calendar"

testToolCases("休業日の暦の操作を暦のAPIに渡す", companyCalendarCases)
