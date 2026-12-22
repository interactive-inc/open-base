/**
 * 全角の数字、空白、ハイフンを半角に寄せる。全角で書かれた番号も見逃さないため。
 */
function normalize(value: string) {
  return value
    .replace(/[０-９]/gu, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[\u3000]/gu, " ")
    .replace(/[\u2010-\u2015\u2212\uff0d]/gu, "-")
}

/** 4桁、4桁、4桁の並び。区切りは無いか、一つの空白かハイフン。前後に数字が続く並びは番号とみなさない。 */
const GROUPED = /(\d{4})[ -]?(\d{4})[ -]?(\d{4})(?!\d)/uy

/**
 * 12桁の数字が個人番号の検査用数字の算式を満たすか。算式は行政手続における特定の個人を識別するための番号の利用等
 * に関する法律に規定する個人番号、個人番号カード、特定個人情報の提供等に関する命令の5条（施行令6条の算式）に従う。
 * 検査用数字以外の11桁を最下位から1桁目と数え、n桁目の数字にnが1から6ならn+1、7から11ならn-5を掛けて足す。
 * 和を11で割った余りが1以下なら検査用数字は0、それ以外は11から余りを引いた数。
 */
function hasIndividualNumberCheckDigit(digits: string) {
  if (!/^\d{12}$/u.test(digits)) {
    return false
  }
  let sum = 0
  for (let n = 1; n <= 11; n += 1) {
    const p = Number(digits[11 - n])
    const q = n <= 6 ? n + 1 : n - 5
    sum += p * q
  }
  const remainder = sum % 11
  const check = remainder <= 1 ? 0 : 11 - remainder
  return check === Number(digits[11])
}

/**
 * 自由記述に個人番号に見える並びがあるか。12桁の数字か、空白かハイフンで4桁ずつに区切った12桁の数字で、検査用
 * 数字が合うものを個人番号とみなす。数字が始まるすべての位置から確かめ、16桁のカード番号の一部のような並びも
 * 見逃さない側に倒す。検査用数字が合わない12桁は電話番号や注文番号の場合があるので拒否しない。
 */
function containsIndividualNumber(this: void, value: string) {
  const text = normalize(value)
  for (let index = 0; index < text.length; index += 1) {
    if (!/\d/u.test(text[index]!) || (index > 0 && /\d/u.test(text[index - 1]!))) {
      continue
    }
    GROUPED.lastIndex = index
    const match = GROUPED.exec(text)
    if (match && hasIndividualNumberCheckDigit(match[1]! + match[2]! + match[3]!)) {
      return true
    }
  }
  return false
}
export const individualNumberRules = Object.freeze({
  hasIndividualNumberCheckDigit,
  containsIndividualNumber,
})
