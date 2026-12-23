import { describe, expect, test } from "vitest"
import { JournalSumValue } from "@open-base/core/accounting/journal/domain/values/journal-sum.value"

describe("計上した明細の合計", () => {
  test.each([0, 1, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])(
    "安全な整数 %s をそのまま返す",
    (amount) => {
      expect(new JournalSumValue({ text: String(amount) }).minor).toBe(amount)
    },
  )

  test.each([
    "9007199254740992",
    "-9007199254740992",
    "9223372036854775807",
    "-9223372036854775808",
  ])("正確に表せない %s は丸めずに null にする", (text) => {
    expect(new JournalSumValue({ text }).minor).toBeNull()
  })

  test.each(["", " 1", "1.5", "1e3"])("整数の文字列以外の %s を拒否する", (text) => {
    expect(() => new JournalSumValue({ text })).toThrow("invalid journal sum")
  })
})
