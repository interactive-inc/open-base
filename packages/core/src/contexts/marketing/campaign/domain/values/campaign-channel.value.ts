type Props = Readonly<{ name: "call" | "email" | "fax" | "post" | "event" | "web" | "other" }>

/** キャンペーンで声を掛ける手段。相手がこの手段を断っていなければ、声を掛けてよい。 */
export class CampaignChannelValue {
  readonly name

  constructor(props: Props) {
    this.name = props.name
    Object.freeze(this)
  }

  /**
   * 相手に、この手段で声を掛けてよいか。対象外の相手には、どの手段でも掛けない。メールは、宣伝のメールを断られたときと、
   * どのアドレスにも届かないときに掛けない。
   */
  accepts(
    target: Readonly<{
      is_excluded: boolean
      refuses_calls: boolean
      refuses_fax: boolean
      cannot_receive_email: boolean
    }>,
  ) {
    return !(
      target.is_excluded ||
      (this.name === "call" && target.refuses_calls) ||
      (this.name === "fax" && target.refuses_fax) ||
      (this.name === "email" && target.cannot_receive_email)
    )
  }
}
