type Props = Readonly<{ locale: string; timeZone: string }>

/** 会社の情報を表示する言語とtimezoneの組。 */
export class CompanyLocaleValue {
  readonly locale
  readonly timeZone

  constructor(props: Props) {
    this.locale = props.locale
    this.timeZone = props.timeZone
    Object.freeze(this)
  }

  /** 書式が正しくても実行環境が知らない言語やtimezoneがあるので、実際に日時を表示して確かめる。 */
  get isSupported(): boolean {
    try {
      new Intl.DateTimeFormat(this.locale, { timeZone: this.timeZone }).format(0)

      return true
    } catch {
      return false
    }
  }
}
