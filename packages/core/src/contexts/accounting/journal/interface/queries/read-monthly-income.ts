import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, UnavailableError } from "@open-base/core/lib/errors"

type Props = Readonly<{ month: string }>

/** 月末日までの損益計算書の収益を返す。決算の振替仕訳では当月の収益を減らさない。 */
export class ReadMonthlyIncome {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const start = props.month + "-01"
    const end = new Date(start + "T00:00:00Z")

    end.setUTCMonth(end.getUTCMonth() + 1, 0)

    const books = await new JournalBookAdapter(this.c).trialBalance({
      from: start,
      to: end.toISOString().slice(0, 10),
      statements: "1",
    })

    if (books instanceof ApplicationError) {
      return books
    }

    return (
      books.statements?.profit_and_loss.revenue_minor ??
      new UnavailableError("journal_statement_unavailable")
    )
  }
}
