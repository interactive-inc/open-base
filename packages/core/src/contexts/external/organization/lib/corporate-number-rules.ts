/**
 * 法人番号の検査用数字を確かめる。法人番号は13桁で、先頭の1桁が検査用数字、続く12桁が基礎番号。
 * 法人番号の指定等に関する省令2条の算式で、基礎番号の最下位の桁を1桁目としたn桁目の数字をPn、nが奇数なら1、
 * 偶数なら2をQnとし、検査用数字を 9 − (Σ Pn×Qn を9で割った余り) とする。
 */
function isCorporateNumber(this: void, value: string): boolean {
  if (!/^[1-9]\d{12}$/.test(value)) {
    return false
  }
  const base = value.slice(1)
  let sum = 0
  for (let n = 1; n <= 12; n++) {
    sum += Number(base[12 - n]) * (n % 2 === 1 ? 1 : 2)
  }
  return Number(value[0]) === 9 - (sum % 9)
}
export const corporateNumberRules = Object.freeze({ isCorporateNumber })
