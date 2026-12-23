type Props = Readonly<{ id: string }>

/** 会社組織のID。導入ごとに会社組織は一つだけで、どの導入でも同じ値を使う。 */
export class CompanyOrganizationIdValue {
  /**
   * 既存の記録と migration がこの値を指すため、変更しない。
   * 旧来の `organization:default` は migration でこの値へ置き換え、旧値を legacy_id に残した。
   */
  static readonly DEFAULT = "ad4f6cb1-774b-43ae-950f-80e9bc67c66d" as const

  readonly id: string

  constructor(props: Props) {
    this.id = props.id
    Object.freeze(this)
  }

  /** この導入の会社組織か。記録が別の組織を指していれば、この導入の台帳には写さない。 */
  get isDefault(): boolean {
    return this.id === CompanyOrganizationIdValue.DEFAULT
  }
}
