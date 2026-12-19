import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { attendanceCases } from "@/mcp/tests/cases/attendance"

testToolCases("勤務と休暇の本人操作を各APIに渡す", attendanceCases)
