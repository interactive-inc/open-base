import { groupBy } from "@open-base/core/lib/utils"

type Balance = Readonly<{ id: string; revision: number; balance_on: string; amount_minor: number }>

type Account = Readonly<{
  id: string
  revision: number
  name: string
  currency: string
  /** 最後に確かめた残高。無ければ null。 */
  balance: Balance | null
  /** その残高の日より後の入出金の合計。 */
  moved_minor: number
}>

/** 交付した請求書の残り。払い過ぎなら負になる。 */
type Receivable = Readonly<{ due_on: string; outstanding_minor: number }>

/** 承認した支払依頼と、そのうち入出金に書いた支払の合計。 */
type Payable = Readonly<{
  installments: readonly Readonly<{ due_on: string; amount_minor: number }>[]
  paid_minor: number
}>

type Props = Readonly<{
  today: string
  until: string
  currency: string
  accounts: readonly Account[]
  /** 読む権限が無いか、業務が無効なら null。 */
  receivables: readonly Receivable[] | null
  payables: readonly Payable[] | null
  /** 支払を数え始める期日。口座の記録を始める前の支払は、払ったかを知る方法が無いので数えない。 */
  payablesDueFrom: string
}>

const total = (values: readonly Readonly<{ amount_minor: number }>[]) => ({
  count: values.length,
  amount_minor: values.reduce((sum, value) => sum + value.amount_minor, 0),
})

/**
 * 最後に確かめた残高から、期日の決まった入金と出金を日ごとに足し引きする。足りなくなることに早く気づくための計算なので、
 * 期日を過ぎた支払は今日払うものとして数え、期日を過ぎた請求は入る日が分からないので数えない。どちらの額も別に返す。
 * 残高が一つも無ければ、どの日の残高も求めない。
 */
export class ForecastCashService {
  execute(props: Props) {
    const inCurrency = props.accounts.filter((account) => account.currency === props.currency)

    const counted = inCurrency.flatMap((account) =>
      account.balance
        ? [
            {
              account_id: account.id,
              name: account.name,
              balance: account.balance,
              moved_minor: account.moved_minor,
              estimated_minor: account.balance.amount_minor + account.moved_minor,
            },
          ]
        : [],
    )

    const opening = counted.length
      ? counted.reduce((sum, account) => sum + account.estimated_minor, 0)
      : null

    const receivables = (props.receivables ?? []).map((item) => ({
      due_on: item.due_on,
      amount_minor: item.outstanding_minor,
    }))

    const inflows = receivables.filter((item) => item.amount_minor > 0)

    const outflows = (props.payables ?? [])
      .flatMap((payable) => this.unpaid(payable))
      .filter((item) => item.due_on >= props.payablesDueFrom)

    const days = this.days(props, opening, inflows, outflows)

    const lowest = days.reduce<{ on: string; amount_minor: number } | null>(
      (low, day) =>
        day.closing_minor !== null && (low === null || day.closing_minor < low.amount_minor)
          ? { on: day.on, amount_minor: day.closing_minor }
          : low,
      null,
    )

    return {
      as_of: props.today,
      until: props.until,
      currency: props.currency,
      accounts: counted,
      /** 計算に使った残高のうち、最も古い日。見通しはこれより新しくならない。 */
      oldest_balance_on: counted.map((account) => account.balance.balance_on).sort()[0] ?? null,
      opening_minor: opening,
      days,
      lowest,
      shortfall_on: days.find((day) => (day.closing_minor ?? 0) < 0)?.on ?? null,
      overdue: {
        receivables_not_counted: total(inflows.filter((item) => item.due_on < props.today)),
        payables_counted_today: total(outflows.filter((item) => item.due_on < props.today)),
      },
      sources: {
        invoices: props.receivables === null ? ("not_readable" as const) : ("counted" as const),
        payment_requests:
          props.payables === null ? ("not_readable" as const) : ("counted" as const),
        payables_due_from: props.payablesDueFrom,
      },
      not_counted: {
        accounts_without_balance: inCurrency
          .filter((account) => account.balance === null)
          .map((account) => account.id),
        accounts_in_other_currency: props.accounts
          .filter((account) => account.currency !== props.currency)
          .map((account) => account.id),
        overpaid_invoices: total(
          receivables
            .filter((item) => item.amount_minor < 0)
            .map((item) => ({ amount_minor: -item.amount_minor })),
        ),
        /** 基盤が期日と額を知らない、よくある入金と出金。 */
        always: ["payroll", "taxes", "loans", "orders_not_invoiced", "purchases_not_requested"],
      },
    }
  }

  /** 支払依頼の、払い終えていない回。払った額は早い回から充てる。 */
  private unpaid(payable: Payable) {
    const schedule = [...payable.installments].sort((a, b) => a.due_on.localeCompare(b.due_on))

    return schedule.flatMap((installment, index) => {
      const before = schedule.slice(0, index).reduce((sum, item) => sum + item.amount_minor, 0)
      const paid = Math.min(Math.max(payable.paid_minor - before, 0), installment.amount_minor)
      const rest = installment.amount_minor - paid

      return rest > 0 ? [{ due_on: installment.due_on, amount_minor: rest }] : []
    })
  }

  /** 入金か出金のある日と、今日だけを、日付の順に返す。 */
  private days(
    props: Props,
    opening: number | null,
    inflows: readonly Readonly<{ due_on: string; amount_minor: number }>[],
    outflows: readonly Readonly<{ due_on: string; amount_minor: number }>[],
  ) {
    const incoming = groupBy(
      inflows.filter((item) => item.due_on >= props.today && item.due_on <= props.until),
      (item) => item.due_on,
    )

    const outgoing = groupBy(
      outflows.filter((item) => item.due_on <= props.until),
      (item) => (item.due_on < props.today ? props.today : item.due_on),
    )

    const dates = [...new Set([props.today, ...incoming.keys(), ...outgoing.keys()])].sort()
    let closing = opening

    return dates.map((on) => {
      const inflow = total(incoming.get(on) ?? []).amount_minor
      const outflow = total(outgoing.get(on) ?? []).amount_minor

      closing = closing === null ? null : closing + inflow - outflow

      return { on, inflow_minor: inflow, outflow_minor: outflow, closing_minor: closing }
    })
  }
}
