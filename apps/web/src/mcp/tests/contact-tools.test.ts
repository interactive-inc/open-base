import { testToolCases } from "@/mcp/tests/support/tool-cases"
import { contactCases } from "@/mcp/tests/cases/contact"

testToolCases("社外の連絡先の操作を連絡先のAPIに渡す", contactCases)
