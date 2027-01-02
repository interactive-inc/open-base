type Props = Readonly<{ text: string }>

/** 計上した明細の合計。SQLiteは64bitの整数で足すので、JavaScriptの数に直す前の文字列で受け取る。 */
export class JournalSumValue {
  private readonly amount

  constructor(props: Props) {
    if (!/^-?\d+$/.test(props.text)) {
      throw new Error("invalid journal sum")
    }

    this.amount = BigInt(props.text)
    Object.freeze(this)
  }

  /** 円の整数。安全な整数に収まらなければ、丸めた額を帳簿に出さないよう null。 */
  get minor() {
    const limit = BigInt(Number.MAX_SAFE_INTEGER)

    return this.amount > limit || this.amount < -limit ? null : Number(this.amount)
  }
}
