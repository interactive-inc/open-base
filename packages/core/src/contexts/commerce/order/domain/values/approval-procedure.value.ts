type Props = Readonly<{ configured: string }>

/** 見積の承認に使う手続きの設定（`<key>@<revision>:<通貨>`）。 */
export class ApprovalProcedureValue {
  private readonly configured

  constructor(props: Props) {
    this.configured = props.configured
    Object.freeze(this)
  }

  /** 設定が見積の通貨を扱うときだけ、Systemで照合する手続きを返す。 */
  forCurrency(currency: string): string | null {
    const suffix = `:${currency}`

    return this.configured.endsWith(suffix) ? this.configured.slice(0, -suffix.length) : null
  }
}
