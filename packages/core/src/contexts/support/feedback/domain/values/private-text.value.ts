type Props = Readonly<{ text: string }>

/**
 * 報告に書かせない、形で見分けられる情報。URL、メールアドレス、電話、4桁ずつに区切った番号、10桁以上の数字の並びを指す。
 * 人や会社の名前は形で見分けられないので、含めない。
 */
export class PrivateTextValue {
  /** URLは、問い合わせの文字列に識別子や資格が入り得るので、どれも含める。電話の形は、年月日の並びには当たらない。 */
  private static readonly PATTERNS = [
    /(?:https?:\/\/|\bwww\.)\S+/iu,
    /[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}/iu,
    /(?<!\d)0\d{1,4}-\d{1,4}-\d{3,4}(?!\d)/u,
    /(?<!\d)\d{4}[ -]\d{4}[ -]\d{4}/u,
    /\d{10,}/u,
  ]

  private static readonly UUID = /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/giu

  readonly text

  constructor(props: Props) {
    this.text = props.text
    Object.freeze(this)
  }

  /** 自由記述に含まれる一つ。無ければ null。全角の英数字と記号は半角とみなし、記録の識別子（UUID）は数えない。 */
  static findIn(text: string) {
    const normalized = text
      .normalize("NFKC")
      .replace(/[\u2010-\u2015\u2212]/gu, "-")
      .replace(PrivateTextValue.UUID, "")

    for (const pattern of PrivateTextValue.PATTERNS) {
      const match = pattern.exec(normalized)

      if (match) {
        return new PrivateTextValue({ text: match[0] })
      }
    }

    return null
  }
}
