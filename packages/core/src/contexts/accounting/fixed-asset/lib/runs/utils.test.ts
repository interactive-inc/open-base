import { expect, test } from "vitest"
import { summaryOf } from "@open-base/core/accounting/fixed-asset/lib/runs/utils"

test("償却明細を件数に変えて、記録した版と仕訳と残件の有無を返す", () => {
  const entry = { id: "entry", revision: 1 } as const
  expect(
    summaryOf(
      { id: "run", lines: [{}, {}], total_yen: 500, journal_entry: entry, remaining: true },
      3,
    ),
  ).toEqual({
    id: "run",
    revision: 3,
    lines: 2,
    total_yen: 500,
    journal_entry: entry,
    remaining: true,
  })
})
test("明細も仕訳もない実行の要約", () => {
  expect(
    summaryOf({ id: "run", lines: [], total_yen: 0, journal_entry: null, remaining: false }, 1),
  ).toEqual({
    id: "run",
    revision: 1,
    lines: 0,
    total_yen: 0,
    journal_entry: null,
    remaining: false,
  })
})
