import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { journalCases } from "@/mcp/tests/cases/journal"

testToolCases("勘定科目、仕訳、元帳、試算表と締めの操作を各APIに渡す", journalCases)
