import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"

/** 税抜の月別売上。月をまたいで記録したときも計上対象の月に帰属させる。 */
export class RevenueJournal {
  changes(
    schedule: RevenueScheduleEntity,
    previous: RevenueScheduleEntity | null,
    accounts: Readonly<{ offset: string; revenue: string }> | "reopen" | null,
  ) {
    const prior = new Set(previous?.version.recorded?.lines.map((line) => line.month))
    const links = new Map(previous?.journalLinks.map((item) => [item.month, item]))
    const changes = []

    for (const line of schedule.version.lines) {
      const recorded = line.status === "recorded"

      if (prior.has(line.month) === recorded || line.amount_minor === 0) {
        continue
      }

      const link = links.get(line.month)
      const old = link ? this.source(schedule.id, line.month, link.revision) : null
      const source = this.source(schedule.id, line.month, schedule.revision)

      if (!accounts) {
        if (link) {
          return new UnavailableError("revenue_journal_unavailable")
        }

        continue
      }

      if (!recorded) {
        if (link && old) {
          changes.push({
            kind: "cancel" as const,
            entryId: link.entry_id,
            reverses: old,
            source: { ...source, context: "revenue_month_void" },
          })
        }

        continue
      }

      if (accounts === "reopen") {
        return new UnavailableError("revenue_journal_unavailable")
      }

      if (schedule.version.currency !== "JPY" || schedule.version.price_basis !== "exclusive") {
        return new ConflictError("revenue_journal_basis_mismatch")
      }

      const lastDay = new Date(Date.parse(line.month + "-01T00:00:00Z"))

      lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0)

      const amount = {
        sub_account_code: null,
        amount_minor: Math.abs(line.amount_minor),
        role: "amount",
        tax: null,
        memo: null,
      }

      changes.push({
        kind: "draft" as const,
        month: line.month,
        old,
        draft: {
          expected_revision: 0,
          entry_date:
            line.recorded_on!.slice(0, 7) === line.month
              ? line.recorded_on
              : lastDay.toISOString().slice(0, 10),
          description: "月別売上の計上",
          counterparty: schedule.version.counterparty,
          lines: [
            {
              ...amount,
              side: line.amount_minor > 0 ? "debit" : "credit",
              account_code: accounts.offset,
            },
            {
              ...amount,
              side: line.amount_minor > 0 ? "credit" : "debit",
              account_code: accounts.revenue,
            },
          ],
          tax: null,
          source,
          corrects: null,
          evidence: [],
          status: "draft",
          change: { type: "drafted" },
          reason: "月別売上から起こした下書き",
        },
      })
    }

    return { changes, links }
  }

  private source(id: string, month: string, revision: number) {
    return { context: "revenue_month", record_id: id + ":" + month + ":" + revision, revision }
  }
}
