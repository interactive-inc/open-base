import { expect, test } from "vitest"
import { EmployeeSearchKeyValue } from "@open-base/core/company/workforce/domain/values/employee-search-key.value"

function key(text: string) {
  return new EmployeeSearchKeyValue({ text }).key
}

test("空白・全角半角・ひらがなとカタカナ・英字の大小をそろえる", () => {
  expect(key("山田　太郎")).toBe(key("山田太郎"))
  expect(key("ﾔﾏﾀﾞ ﾀﾛｳ")).toBe(key("やまだたろう"))
  expect(key("ＥＭＰ－００１")).toBe(key("emp-001"))
})
