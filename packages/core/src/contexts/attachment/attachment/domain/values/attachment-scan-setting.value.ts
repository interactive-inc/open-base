type Props = Readonly<{ notConfigured: boolean }>

/** 検査器を構成しないまま添付を預かってよいかという、配備の設定。 */
export class AttachmentScanSettingValue {
  readonly notConfigured: boolean

  private constructor(props: Props) {
    this.notConfigured = props.notConfigured

    Object.freeze(this)
  }

  /** "true" だけが検査を構成しない明示で、未設定、空、"false" は検査を求める。 */
  static create(value: string | undefined): AttachmentScanSettingValue | Error {
    if (value === undefined || value === "" || value === "false") {
      return new AttachmentScanSettingValue({ notConfigured: false })
    }

    if (value === "true") {
      return new AttachmentScanSettingValue({ notConfigured: true })
    }

    return new Error("invalid attachment scan setting")
  }
}
