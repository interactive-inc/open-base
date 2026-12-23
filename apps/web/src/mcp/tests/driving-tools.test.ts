import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { drivingCases } from "@/mcp/tests/cases/driving"

testToolCases("安全運転の記録の操作を安全運転のAPIに渡す", drivingCases)
