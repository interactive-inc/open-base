import type { Context } from "@open-base/core/lib/database/execution-context"
import type { InvoiceEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice.entity"
import { TaxRegistrations } from "@open-base/core/accounting/tax/interface/operations/tax-registrations"

type Props = Readonly<{ invoice: InvoiceEntity }>

/**
 * 交付する請求書の下書きに固定した発行者の登録情報が、最新の版のままかを確かめる。
 * 固定した版は保存済みの下書きにしか無いので、入口では決められない。交付でない版は確かめない。
 */
export class InvoiceIssuerAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    if (props.invoice.version.status !== "issued") {
      return true
    }

    const current = await new TaxRegistrations(this.c).issuerOn(
      props.invoice.version.issued_on,
      props.invoice.version.lines.map((line) => line.tax.taxed_on),
    )

    return (
      !!current &&
      current.coversTransactions &&
      (current.registration_number !== null || current.exemptWithoutRegistrations) &&
      current.registration_number === props.invoice.taxing.issuer.registration_number &&
      current.profile.id === props.invoice.taxing.issuer.profile.id &&
      current.profile.revision === props.invoice.taxing.issuer.profile.revision
    )
  }
}
