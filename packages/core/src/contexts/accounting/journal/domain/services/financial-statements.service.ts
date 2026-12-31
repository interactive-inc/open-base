import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalPeriodRangeValue } from "@open-base/core/accounting/journal/domain/values/journal-period-range.value"

type Row = Readonly<{
  code: string
  name: string
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  opening_minor: number
  closing_minor: number
  movement: bigint
}>
type Props = Readonly<{
  from: string
  to: string
  rows: readonly Row[]
  equityCode: string | undefined
  lastPosting: number
}>

/** 管理用の計算書。貸借には振替を含め、損益は振替とその逆仕訳を除いた期間の増減で求める。 */
export class FinancialStatementsService {
  calculate(props: Props) {
    const assets = []
    const liabilities = []
    const equity = []
    const revenue = []
    const expenses = []
    let asset = 0n
    let liability = 0n
    let capital = 0n
    let income = 0n
    let cost = 0n
    let openProfit = 0n
    const transfer = []

    for (const row of props.rows) {
      const closing = BigInt(row.closing_minor)
      const report = { code: row.code, name: row.name, amount_minor: row.closing_minor }

      switch (row.category) {
        case "asset":
          asset += closing
          assets.push(report)

          break
        case "liability":
          liability += closing
          liabilities.push(report)

          break
        case "equity":
          capital += closing
          equity.push(report)

          break
        case "revenue":
        case "expense": {
          if (!Number.isSafeInteger(Number(row.movement))) {
            return new UnprocessableError("journal_amount_out_of_range")
          }

          if (row.category === "revenue") {
            income += row.movement
            revenue.push({ ...report, amount_minor: Number(row.movement) })
          } else {
            cost += row.movement
            expenses.push({ ...report, amount_minor: Number(row.movement) })
          }

          const balance = row.category === "revenue" ? closing : -closing

          openProfit += balance

          if (props.equityCode && row.opening_minor !== 0) {
            return new ConflictError("journal_transfer_opening_balance")
          }

          if (props.equityCode && balance !== 0n) {
            transfer.push(this.line(row.code, balance))
          }

          break
        }
      }
    }

    const net = income - cost

    if (
      ![asset, liability, capital, income, cost, net, openProfit, capital + openProfit].every(
        (amount) => Number.isSafeInteger(Number(amount)),
      )
    ) {
      return new UnprocessableError("journal_amount_out_of_range")
    }

    const balanced = asset === liability + capital + openProfit

    if (props.equityCode) {
      if (
        !balanced ||
        !JournalPeriodRangeValue.of({ type: "year", starts_on: props.from, ends_on: props.to })
      ) {
        return new ConflictError("journal_transfer_period_invalid")
      }

      if (openProfit !== 0n) {
        transfer.push(this.line(props.equityCode, -openProfit))
      }

      if (transfer.length > EntryChangeValue.MAX_LINES) {
        return new UnprocessableError("journal_transfer_line_limit")
      }

      if (
        !Number.isSafeInteger(
          Number(
            transfer.reduce(
              (sum, item) => (item.side === "debit" ? sum + BigInt(item.amount_minor) : sum),
              0n,
            ),
          ),
        )
      ) {
        return new UnprocessableError("journal_amount_out_of_range")
      }
    }

    return {
      balance_sheet: {
        assets,
        liabilities,
        equity,
        assets_minor: Number(asset),
        liabilities_minor: Number(liability),
        equity_minor: Number(capital),
        untransferred_profit_minor: Number(openProfit),
        balanced,
      },
      profit_and_loss: {
        revenue,
        expenses,
        revenue_minor: Number(income),
        expenses_minor: Number(cost),
        profit_minor: Number(net),
      },
      transfer:
        props.equityCode && transfer.length
          ? {
              fiscal_transfer: {
                from: props.from,
                to: props.to,
                equity_code: props.equityCode,
                last_posting_number: props.lastPosting,
              },
              entry_date: props.to,
              description: "年度末の損益振替",
              tax: null,
              counterparty: null,
              source: null,
              corrects: null,
              lines: transfer,
              evidence: [],
              expected_revision: 0,
              status: "draft",
              change: { type: "drafted" },
              reason: "年度末の損益振替",
            }
          : null,
    }
  }

  private line(account: string, balance: bigint) {
    return {
      account_code: account,
      sub_account_code: null,
      side: balance > 0n ? "debit" : "credit",
      amount_minor: Number(balance > 0n ? balance : -balance),
      role: "amount",
      tax: null,
      memo: null,
    }
  }
}
