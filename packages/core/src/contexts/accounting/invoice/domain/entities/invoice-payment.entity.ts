import { ConflictError } from "@open-base/core/lib/errors"
import type { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"

/**
 * 消し込む先の請求書の今の状態。`outstanding_minor` は、税込の額から交付した返還の請求書と、
 * この入金を除く入金の今の消し込みを引いた残り。照合だけに使い、利用者には返さない。
 */
type Target = Readonly<{
  id: string
  kind: "invoice" | "return"
  status: "draft" | "issued" | "voided" | "discarded"
  counterparty_id: string
  outstanding_minor: number
}>

type Props = Readonly<{ version: PaymentChangeValue }>

/**
 * 入金の版。記録した入金は、受け取った日、額、方法を変えず、消し込みだけを版を足してやり直す。
 * 取り消した入金には版を足さない。消し込む先は同じ相手に交付して取り消していない請求書で、
 * 請求書ごとの残りを超えて消し込まない。
 */
export class InvoicePaymentEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の記録。 */
  static open(command: PaymentChangeValue, targets: readonly Target[]) {
    if (command.expected_revision !== 0) {
      return new ConflictError("invoice_payment_revision_conflict")
    }

    if (command.change.type !== "recorded" || command.refunds?.length) {
      return new ConflictError("invalid_invoice_payment_transition")
    }

    return (
      InvoicePaymentEntity.checkAllocations(command, targets) ??
      new InvoicePaymentEntity({ version: command })
    )
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 入金した取引先の名称と版が最新かを保存の前に確かめる版か。 */
  get checksCounterparty() {
    return this.version.change.type === "recorded"
  }

  /** 次の版。 */
  change(command: PaymentChangeValue, targets: readonly Target[]) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("invoice_payment_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("invoice_payment_final")
    }

    if (
      command.id !== this.id ||
      command.change.type === "recorded" ||
      !command.hasSameReceipt(this.version) ||
      !command.followsRefundHistory(this.version)
    ) {
      return new ConflictError("invalid_invoice_payment_transition")
    }

    return (
      InvoicePaymentEntity.checkAllocations(command, targets) ??
      new InvoicePaymentEntity({ version: command })
    )
  }

  private static checkAllocations(command: PaymentChangeValue, targets: readonly Target[]) {
    const known = new Map(targets.map((target) => [target.id, target]))

    for (const allocation of command.allocations) {
      const target = known.get(allocation.invoice_id)

      if (
        !target ||
        target.kind !== "invoice" ||
        target.status !== "issued" ||
        target.counterparty_id !== command.counterparty.id
      ) {
        return new ConflictError("invoice_allocation_invalid")
      }

      if (allocation.amount_minor > target.outstanding_minor) {
        return new ConflictError("invoice_overallocated")
      }
    }

    return null
  }
}
