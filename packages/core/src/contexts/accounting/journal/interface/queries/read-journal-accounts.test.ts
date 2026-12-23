import { describe, expect, test } from "vitest"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"

describe("他のcontextに渡す勘定科目", () => {
  const readJournalAccounts = new ReadJournalAccounts(unitContext)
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
    expect(readJournalAccounts.toHead(row(category))).toEqual({
      id,
      revision: 2,
      code: "100",
      name: "Account",
      normal_side: side,
      status: "active",
    })
  })

  test("未定義の科目区分を拒否する", () => {
    expect(() => readJournalAccounts.toHead(row("unknown"))).toThrow()
  })
})
