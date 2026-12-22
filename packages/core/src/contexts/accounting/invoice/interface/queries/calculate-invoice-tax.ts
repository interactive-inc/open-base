import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { TaxCalculator } from "@open-base/core/accounting/tax/interface/operations/open-tax-calculator"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/open-tax-registrations"

type Props = Readonly<{ invoice: InvoiceChangeValue }>

/**
 * 交付の日に効力のある自社の登録番号と、自社の端数処理で、一枚の請求書の税額を税率ごとに一回だけ
 * 端数処理して計算する。
 */
export class CalculateInvoiceTax {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const invoice = props.invoice
    const issuer = await new TaxRegistrations(this.c).issuerOn(invoice.issued_on)

    if (!issuer?.registration_number) {
      return new ConflictError("invoice_issuer_unregistered")
    }

    if (issuer.invoice_rounding === null) {
      return new ConflictError("invoice_tax_rounding_unset")
    }

    const tax = new TaxCalculator().invoice({
      currency: "JPY",
      price_basis: invoice.price_basis,
      rounding: issuer.invoice_rounding,
      lines: invoice.lines.map((line) => ({ amount_minor: line.amount_minor, ...line.tax })),
    })

    if (tax instanceof ApplicationError) {
      return new ConflictError("invoice_tax_invalid", undefined, { cause: tax })
    }

    return {
      issuer: {
        name: issuer.name,
        registration_number: issuer.registration_number,
        profile: issuer.profile,
      },
      tax,
    }
  }
}
