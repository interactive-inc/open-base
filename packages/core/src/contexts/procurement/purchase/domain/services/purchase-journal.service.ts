import type { PurchaseEntity } from "@open-base/core/procurement/purchase/domain/entities/purchase.entity"
import { groupBy } from "@open-base/core/lib/utils"

type Accounts = Readonly<{
  expense: string
  inventory: string
  payable: string
  cash: string
  tax?: string | undefined
}>

type Allocation = Readonly<{
  project_id?: string | undefined
  organization_id?: string | undefined
}>

/**
 * 検収した分と支払の仕訳の下書き。検収は、在庫の品目を指す明細を棚卸資産、ほかの明細を費用の借方に、買掛金か未払金を
 * 貸方に置く。金額は発注した単価と数量から求め、消費税の区分のある明細は税込の金額として渡し、仮払消費税の科目があれば仕訳の側が控除できる税額を分ける。支払は負債を借方に、払った
 * 科目を貸方に置く。案件と部門を行に写し、部門ごとにも貸借を一致させる。円でない購買と、ほかの版では作らない。
 */
export class PurchaseJournalService {
  draft(purchase: PurchaseEntity, accounts: Accounts, id: string) {
    if (purchase.version.currency !== "JPY") {
      return null
    }

    if (purchase.version.change.type === "inspected") {
      return this.acceptance(purchase, accounts, id)
    }

    return purchase.version.change.type === "paid" ? this.payment(purchase, accounts, id) : null
  }

  /** 最後に合格した受領の分。不合格と、金額の無い受領では作らない。 */
  private acceptance(purchase: PurchaseEntity, accounts: Accounts, id: string) {
    const receipt = purchase.version.receipts.at(-1)
    const inspection = purchase.version.inspections.at(-1)

    if (!receipt || inspection?.result !== "accepted") {
      return null
    }

    const accepted = purchase.version.lines.flatMap((line, index) => {
      const amount = (receipt.quantities?.[index] ?? line.quantity) * line.unit_minor

      return amount > 0 ? [{ ...line, amount }] : []
    })

    if (accepted.length === 0) {
      return null
    }

    const debits = [
      ...groupBy(accepted, (line) =>
        JSON.stringify([
          line.item_id !== undefined,
          line.tax_category,
          line.project_id,
          line.organization_id,
        ]),
      ).values(),
    ].map((lines) => {
      const first = lines[0]!

      return this.line(
        "debit",
        first.item_id === undefined ? accounts.expense : accounts.inventory,
        lines.reduce((sum, line) => sum + line.amount, 0),
        first,
        first.tax_category === undefined
          ? null
          : {
              category: first.tax_category,
              taxed_on: receipt.received_on,
              date_basis: "delivery",
              transitional: null,
            },
      )
    })

    const credits = [...groupBy(accepted, (line) => line.organization_id)].map((group) =>
      this.line(
        "credit",
        accounts.payable,
        group[1].reduce((sum, line) => sum + line.amount, 0),
        { organization_id: group[0] },
        null,
      ),
    )

    return this.entry(purchase, {
      id,
      context: "purchase",
      // 一度に全て検収した購買は、手で起こす仕訳と同じく購買の識別子だけを出所にする。
      recordId:
        purchase.version.receipts.length === 1 && purchase.version.status === "accepted"
          ? purchase.id
          : `${purchase.id}:${purchase.version.receipts.length}`,
      date: inspection.inspected_on,
      lines: [...debits, ...credits],
      tax: debits.some((line) => line.tax !== null)
        ? { price_basis: "inclusive", rounding: null }
        : null,
      reason: "検収の記録から起こした下書き",
    })
  }

  /** 今回の支払の分。部門が分かれた購買では、それまでの累計を発注額の比で部門に割り、前の回との差を今回の分にする。 */
  private payment(purchase: PurchaseEntity, accounts: Accounts, id: string) {
    const payment = purchase.version.payment

    if (!payment || payment.amount_minor === 0 || purchase.version.total_minor === 0) {
      return null
    }

    const paid = payment.parts?.at(-1)?.amount_minor ?? payment.amount_minor
    const before = payment.amount_minor - paid

    if (paid === 0) {
      return null
    }

    let reached = 0

    const shares = [...groupBy(purchase.version.lines, (line) => line.organization_id)].flatMap(
      (group) => {
        const from = reached

        reached += group[1].reduce((sum, line) => sum + line.amount_minor, 0)

        const until = (limit: number) =>
          this.share(limit, reached, purchase.version.total_minor) -
          this.share(limit, from, purchase.version.total_minor)

        const amount = until(payment.amount_minor) - until(before)

        return amount > 0 ? [{ amount, organization_id: group[0] }] : []
      },
    )

    return this.entry(purchase, {
      id,
      context: "purchase_payment",
      recordId: `${purchase.id}:${payment.parts?.length ?? 1}`,
      date: payment.paid_on,
      lines: [
        ...shares.map((item) => this.line("debit", accounts.payable, item.amount, item, null)),
        ...shares.map((item) => this.line("credit", accounts.cash, item.amount, item, null)),
      ],
      tax: null,
      reason: "支払の記録から起こした下書き",
    })
  }

  private share(amount: number, part: number, whole: number) {
    return Number((BigInt(amount) * BigInt(part)) / BigInt(whole))
  }

  private line(
    side: "debit" | "credit",
    account: string,
    amount: number,
    allocation: Allocation,
    tax: Readonly<{
      category: string
      taxed_on: string
      date_basis: string
      transitional: null
    }> | null,
  ) {
    return {
      side,
      account_code: account,
      sub_account_code: null,
      amount_minor: amount,
      role: "amount" as const,
      tax,
      memo: null,
      ...(allocation.project_id === undefined ? {} : { project_id: allocation.project_id }),
      ...(allocation.organization_id === undefined
        ? {}
        : { organization_id: allocation.organization_id }),
    }
  }

  private entry(
    purchase: PurchaseEntity,
    draft: Readonly<{
      id: string
      context: "purchase" | "purchase_payment"
      recordId: string
      date: string
      lines: readonly ReturnType<PurchaseJournalService["line"]>[]
      tax: Readonly<{ price_basis: "inclusive"; rounding: null }> | null
      reason: string
    }>,
  ) {
    return {
      id: draft.id,
      expected_revision: 0,
      entry_date: draft.date,
      description: purchase.version.name,
      counterparty: {
        id: purchase.version.counterparty_id,
        revision: purchase.version.counterparty_revision,
        name: purchase.version.counterparty_name,
      },
      lines: draft.lines,
      tax: draft.tax,
      source: {
        context: draft.context,
        record_id: draft.recordId,
        revision: purchase.revision,
      },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: draft.reason,
    }
  }
}
