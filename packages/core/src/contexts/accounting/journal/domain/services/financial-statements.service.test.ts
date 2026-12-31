import { expect, test } from "vitest"
import { FinancialStatementsService } from "@open-base/core/accounting/journal/domain/services/financial-statements.service"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"

test("期末振替は純資産の行を含めて上限を判定し、帳票だけなら件数を制限しない", () => {
  const accounts = Array.from({ length: 1000 }, (_, index) => ({
    code: "R" + index,
    name: "Revenue",
    category: "revenue" as const,
    opening_minor: 0,
    closing_minor: 1,
    movement: 1n,
  }))
  const report = (count: number, equityCode?: string) =>
    new FinancialStatementsService().calculate({
      from: "2027-01-01",
      to: "2027-12-31",
      lastPosting: 2,
      equityCode,
      rows: [
        {
          code: "100",
          name: "Cash",
          category: "asset",
          opening_minor: 0,
          closing_minor: count,
          movement: BigInt(count),
        },
        ...accounts.slice(0, count),
      ],
    })
  const limit = report(999, "300")
  if (limit instanceof ApplicationError || !limit.transfer) {
    throw new Error("missing transfer")
  }
  expect(limit.transfer.lines).toHaveLength(EntryChangeValue.MAX_LINES)
  expect(report(1000, "300")).toMatchObject({
    constructor: UnprocessableError,
    code: "journal_transfer_line_limit",
  })
  expect(report(1000)).toMatchObject({ profit_and_loss: { profit_minor: 1000 }, transfer: null })
})
