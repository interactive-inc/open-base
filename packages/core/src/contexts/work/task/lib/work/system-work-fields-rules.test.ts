import { expect, test } from "vitest"
import { systemWorkFieldsRules } from "@open-base/core/work/task/lib/work/system-work-fields-rules"

test("作業内容は改行と前後の空白を正規化し、空欄と上限超過を拒否する", () => {
  expect(systemWorkFieldsRules.content.parse(" A\r\nB ")).toBe("A\nB")
  expect(systemWorkFieldsRules.content.safeParse(" \n ").success).toBe(false)
  expect(systemWorkFieldsRules.content.safeParse("a".repeat(10001)).success).toBe(false)
})
