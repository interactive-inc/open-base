type Props = Readonly<{ name: "call" | "email" | "post" | "event" | "web" | "other" }>

/** キャンペーンで声を掛ける手段。相手が断ったのがこの手段でなければ、声を掛けてよい。 */
export class CampaignChannelValue {
  readonly name

  constructor(props: Props) {
    this.name = props.name
    Object.freeze(this)
  }

  /** 相手に、この手段で声を掛けてよいか。対象外の相手には、どの手段でも掛けない。 */
  accepts(
    target: Readonly<{ is_excluded: boolean; refuses_calls: boolean; refuses_email: boolean }>,
  ) {
    return !(
      target.is_excluded ||
      (this.name === "call" && target.refuses_calls) ||
      (this.name === "email" && target.refuses_email)
    )
  }
}
