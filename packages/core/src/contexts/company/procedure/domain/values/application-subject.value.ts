type Props = Readonly<{
  seriesId: string
  version: number
}>

/**
 * 申請の案件が指す対象。どの申請も同じ形で、申請の系列と提案の版をそのまま指す。評価など、ほかの業務が自分の記録を
 * 指す案件と、この形で見分ける。
 */
export class ApplicationSubjectValue {
  /** 申請の案件だけを読むときの絞り込み。 */
  static readonly TYPE = Object.freeze({ context: "company", kind: "application" })

  readonly context = ApplicationSubjectValue.TYPE.context
  readonly kind = ApplicationSubjectValue.TYPE.kind
  readonly id: string
  readonly version: string

  constructor(props: Props) {
    this.id = props.seriesId
    this.version = String(props.version)
    Object.freeze(this)
  }
}
