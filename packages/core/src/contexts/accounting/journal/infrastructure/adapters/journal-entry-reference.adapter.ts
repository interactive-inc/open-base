import { JournalBookAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-book.adapter"
import { sameJson } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalTaxAdapter } from "@open-base/core/accounting/journal/infrastructure/adapters/journal-tax.adapter"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

type Props = Readonly<{ entry: EntryChangeValue }>

/**
 * 仕訳の版の検証に要る税額、勘定科目、締めた期間、訂正する元の仕訳を、版の種類に応じて読む。
 * 他のcontextから下書きを受けるときも、同じものを読んで検証する。
 */
export class JournalEntryReferenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const tax = props.entry.isDraft
      ? await new JournalTaxAdapter(this.c).execute({ entry: props.entry })
      : null

    if (tax instanceof ApplicationError) {
      return tax
    }

    const discarding = props.entry.change.type === "discarded"

    if (!discarding && props.entry.fiscal_transfer && !props.entry.corrects) {
      const report = await new JournalBookAdapter(this.c).trialBalance({
        from: props.entry.fiscal_transfer.from,
        to: props.entry.fiscal_transfer.to,
        transfer_to: props.entry.fiscal_transfer.equity_code,
      })

      if (report instanceof ApplicationError) {
        return report
      }

      const proposed = report.statements?.transfer

      if (
        !proposed ||
        !sameJson(props.entry.fiscal_transfer, proposed.fiscal_transfer) ||
        !sameJson(props.entry.lines, proposed.lines)
      ) {
        return new ConflictError("journal_transfer_stale")
      }
    }

    const accounts = discarding
      ? []
      : await new JournalAccountRepository(this.c).findActiveByCodes(
          props.entry.lines.map((line) => line.account_code),
        )

    const periods =
      props.entry.change.type === "posted"
        ? await new JournalPeriodRepository(this.c).findOverlapping(
            props.entry.entry_date,
            props.entry.entry_date,
          )
        : []

    const original =
      props.entry.corrects && !discarding
        ? await new JournalEntryRepository(this.c).findCorrectionTarget(
            props.entry.corrects.entry_id,
          )
        : null

    return {
      tax,
      accounts,
      closed: periods.some((period) => period.isClosed),
      original,
    }
  }
}
