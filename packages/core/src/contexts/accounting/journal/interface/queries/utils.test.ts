import { describe, expect, test } from "vitest"
import {
  toJournalAccountHead,
  toYen,
} from "@open-base/core/accounting/journal/interface/queries/utils"

describe("toYen", () => {
  test.each([0, 1, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])(
    "安全な整数 %s をそのまま返す",
    (amount) => {
      expect(toYen(String(amount))).toBe(amount)
    },
  )

  test.each([
    "9007199254740992",
    "-9007199254740992",
    "9223372036854775807",
    "-9223372036854775808",
  ])("正確に表せない %s は丸めずに拒否する", (amount) => {
    expect(toYen(amount)).toBeNull()
  })

  test.each(["", " 1", "1.5", "1e3", null, 1])("整数の文字列以外の %s を拒否する", (amount) => {
    expect(() => toYen(amount)).toThrow()
  })
})

describe("toJournalAccountHead", () => {
  const id = crypto.randomUUID()
  const row = (category: string) => ({
    id,
    revision: 2,
    snapshot_json: JSON.stringify({
      id,
      expected_revision: 1,
      code: "100",
      name: "Account",
      category,
      valid_from: "2026-01-01",
      valid_until: null,
      sub_accounts: [],
      status: "active",
      change: { type: "updated" },
      reason: "Update",
    }),
  })

  test.each([
    ["asset", "debit"],
    ["expense", "debit"],
    ["liability", "credit"],
    ["equity", "credit"],
    ["revenue", "credit"],
  ])("科目区分 %s から残高を持つ側を求めて公開項目だけを返す", (category, side) => {
    expect(toJournalAccountHead(row(category))).toEqual({
      id,
      revision: 2,
      code: "100",
      name: "Account",
      normal_side: side,
      status: "active",
    })
  })

  test("未定義の科目区分を拒否する", () => {
    expect(() => toJournalAccountHead(row("unknown"))).toThrow()
  })
})
