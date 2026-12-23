type Props = Readonly<{ digits: string }>

/** 個人番号に見える12桁の数字。検査用数字が合うものだけを個人番号とみなす。 */
export class IndividualNumberValue {
  /** 4桁、4桁、4桁の並び。区切りは無いか、一つの空白かハイフン。後に数字が続く並びは番号とみなさない。 */
  private static readonly GROUPED = /^(\d{4})[ -]?(\d{4})[ -]?(\d{4})(?!\d)/u

  readonly digits

  constructor(props: Props) {
    this.digits = props.digits

    if (!IndividualNumberValue.isValid(props.digits)) {
      throw new Error("invalid individual number")
    }

    Object.freeze(this)
  }

  /**
   * 12桁の数字が個人番号の検査用数字の算式を満たすか。算式は行政手続における特定の個人を識別するための番号の利用等
   * に関する法律に規定する個人番号、個人番号カード、特定個人情報の提供等に関する命令の5条（施行令6条の算式）に従う。
   * 検査用数字以外の11桁を最下位から1桁目と数え、n桁目の数字にnが1から6ならn+1、7から11ならn-5を掛けて足す。
   * 和を11で割った余りが1以下なら検査用数字は0、それ以外は11から余りを引いた数。
   */
  static isValid(digits: string) {
    if (!/^\d{12}$/u.test(digits)) {
      return false
    }

    let sum = 0

    for (let n = 1; n <= 11; n += 1) {
      sum += Number(digits[11 - n]) * (n <= 6 ? n + 1 : n - 5)
    }

    const remainder = sum % 11

    return (remainder <= 1 ? 0 : 11 - remainder) === Number(digits[11])
  }

  /**
   * 自由記述に最初に現れる個人番号。無ければ null。12桁の数字か、空白かハイフンで4桁ずつに区切った12桁の数字を、数字が
   * 始まるすべての位置から確かめ、16桁のカード番号の一部のような並びも見逃さない側に倒す。検査用数字が合わない12桁は
   * 電話番号や注文番号の場合があるので拾わない。
   */
  static findIn(text: string) {
    const normalized = IndividualNumberValue.normalize(text)

    for (const start of normalized.matchAll(/(?<!\d)\d/gu)) {
      const match = IndividualNumberValue.GROUPED.exec(
        normalized.slice(start.index, start.index + 15),
      )

      const digits = match ? match.slice(1).join("") : ""

      if (IndividualNumberValue.isValid(digits)) {
        return new IndividualNumberValue({ digits })
      }
    }

    return null
  }

  /** 全角の数字、空白、ハイフンを半角に寄せる。全角で書かれた番号も見逃さないため。 */
  private static normalize(text: string) {
    return text
      .replace(/[０-９]/gu, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
      .replace(/[\u3000]/gu, " ")
      .replace(/[\u2010-\u2015\u2212\uff0d]/gu, "-")
  }
}
