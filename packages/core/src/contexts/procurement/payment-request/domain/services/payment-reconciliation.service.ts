import type { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"

type Payment = Readonly<{ paid_on: string; amount_minor: number; method: string }>
type Purchase = Readonly<{
  id: string
  revision: number
  status: string
  counterparty_id: string
  currency: string
  total_minor: number
  due_on: string | null
  single_payment: boolean
  payments: readonly Payment[]
}>

/** 承認額に対する残りと、各期日までに実際に払った累計を照合する。実績を特定の回に割り当てたことにはしない。 */
export class PaymentReconciliationService {
  /** 期日の早い発注から順に、同じ支払予定額を二重に充てないよう累計で比べる。 */
  plan(request: PaymentRequestChangeValue, purchases: ReadonlyMap<string, Purchase>) {
    const groups = new Map<string, Purchase[]>()
    let required = 0

    for (const id of request.purchase_ids) {
      const purchase = purchases.get(id)

      if (
        !purchase ||
        purchase.counterparty_id !== request.payee.counterparty?.id ||
        purchase.status === "cancelled" ||
        purchase.status === "requested" ||
        purchase.payments.length
      ) {
        return { status: "review", reason: "purchase_unavailable", purchase_id: id } as const
      }

      if (purchase.currency !== request.currency) {
        return { status: "review", reason: "currency_mismatch", purchase_id: id } as const
      }

      if (!purchase.due_on) {
        return { status: "review", reason: "deadline_unknown", purchase_id: id } as const
      }

      const group = groups.get(purchase.due_on) ?? []

      group.push(purchase)
      groups.set(purchase.due_on, group)
    }

    const schedule = request.installments ?? [
      { due_on: request.due_on, amount_minor: request.amount_minor },
    ]

    const deadlines = []
    let scheduled = 0
    let index = 0

    for (const due of [...groups.keys()].sort()) {
      const orders = groups.get(due)!

      for (const order of orders) {
        required += order.total_minor
      }

      if (!Number.isSafeInteger(required)) {
        return { status: "review", reason: "amount_overflow" } as const
      }

      while (index < schedule.length && schedule[index]!.due_on <= due) {
        scheduled += schedule[index]!.amount_minor
        index++
      }

      deadlines.push({
        due_on: due,
        purchases: orders.map((order) => ({
          id: order.id,
          revision: order.revision,
          ordered_minor: order.total_minor,
        })),
        required_minor: required,
        scheduled_minor: scheduled,
        shortfall_minor: Math.max(0, required - scheduled),
      })
    }

    const reason = deadlines.some((item) => item.shortfall_minor > 0)
      ? "deadline_shortfall"
      : required !== request.amount_minor
        ? "amount_mismatch"
        : null

    return { status: reason ? "review" : "covered", reason, deadlines }
  }

  compare(
    request: PaymentRequestChangeValue,
    purchases: ReadonlyMap<string, Purchase>,
    today: string,
  ) {
    if (request.status !== "approved" || request.purchase_ids.length === 0) {
      return null
    }

    const payments: (Payment & {
      source: { context: "purchase_payment"; record_id: string; revision: number }
    })[] = []

    const references = []
    let ordered = 0
    let paid = 0
    let discrepancy = false

    for (const id of request.purchase_ids) {
      const purchase = purchases.get(id)

      if (
        !purchase ||
        purchase.counterparty_id !== request.payee.counterparty?.id ||
        purchase.status === "cancelled" ||
        purchase.status === "requested"
      ) {
        return { status: "review", reason: "purchase_unavailable", purchase_id: id } as const
      }

      if (purchase.currency !== request.currency) {
        return { status: "review", reason: "currency_mismatch", purchase_id: id } as const
      }

      let settled = 0

      for (const index of purchase.payments.keys()) {
        const part = purchase.payments[index]!

        payments.push({
          ...part,
          source: {
            context: "purchase_payment",
            record_id: id + ":" + (index + 1),
            revision: purchase.revision,
          },
        })

        settled += part.amount_minor
      }

      ordered += purchase.total_minor
      paid += settled

      if (!Number.isSafeInteger(ordered) || !Number.isSafeInteger(paid)) {
        return { status: "review", reason: "amount_overflow" } as const
      }

      const outstanding = purchase.total_minor - settled
      const last = purchase.payments.at(-1)

      // 分割を指定しなかった支払は購買側で完了している。差額を次回に払える残りとして扱わない。
      discrepancy ||= outstanding < 0 || (purchase.single_payment && outstanding > 0)

      references.push({
        id,
        revision: purchase.revision,
        due_on: purchase.due_on,
        ordered_minor: purchase.total_minor,
        paid_minor: settled,
        remaining_minor: outstanding,
        overdue: purchase.due_on !== null && outstanding > 0 && purchase.due_on < today,
        paid_late: Boolean(purchase.due_on && last && last.paid_on > purchase.due_on),
      })
    }

    payments.sort((a, b) => a.paid_on.localeCompare(b.paid_on))

    const schedule = request.installments ?? [
      { due_on: request.due_on, amount_minor: request.amount_minor },
    ]

    let index = 0
    let paidByDue = 0
    let scheduled = 0

    const installments = schedule.map((item) => {
      scheduled += item.amount_minor

      while (index < payments.length && payments[index]!.paid_on <= item.due_on) {
        paidByDue += payments[index]!.amount_minor
        index += 1
      }

      return {
        ...item,
        scheduled_minor: scheduled,
        paid_by_due_minor: paidByDue,
        shortfall_minor: Math.max(0, scheduled - paidByDue),
        remaining_minor: Math.max(0, scheduled - paid),
      }
    })

    const remaining = request.amount_minor - paid
    const mismatch = discrepancy || ordered !== request.amount_minor || remaining < 0

    return {
      status: mismatch ? "review" : remaining === 0 ? "settled" : paid === 0 ? "unpaid" : "partial",
      reason: mismatch ? "amount_mismatch" : null,
      currency: request.currency,
      approved_minor: request.amount_minor,
      ordered_minor: ordered,
      paid_minor: paid,
      remaining_minor: remaining,
      purchases: references,
      payments,
      installments,
    }
  }
}
