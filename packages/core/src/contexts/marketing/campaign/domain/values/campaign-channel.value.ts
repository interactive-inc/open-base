type Props = Readonly<{ name: "call" | "email" | "post" | "event" | "web" | "other" }>

/** キャンペーンで声を掛ける手段。相手が断ったのがこの手段でなければ、声を掛けてよい。 */
export class CampaignChannelValue {
  readonly name

  constructor(props: Props) {
    this.name = props.name
    Object.freeze(this)
  }

  /** 相手に、この手段で声を掛けてよいか。対象外の相手には、どの手段でも掛けない。 */
  accepts(target: Readonly<{ isExcluded: boolean; refusesCalls: boolean; refusesEmail: boolean }>) {
    return !(
      target.isExcluded ||
      (this.name === "call" && target.refusesCalls) ||
      (this.name === "email" && target.refusesEmail)
    )
  }
}
