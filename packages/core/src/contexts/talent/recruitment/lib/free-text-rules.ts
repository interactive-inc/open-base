import { z } from "zod"

/** 12桁の数字の並び。区切りに空白とハイフンを許す。個人番号の紛れ込みを見つける。 */
const INDIVIDUAL_NUMBER = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/u

/** 個人番号に見える数字の並びを含むか。選考の段階では個人番号を集めない（番号法15条、20条）。 */
function containsIndividualNumber(this: void, value: string) {
  return INDIVIDUAL_NUMBER.test(value)
}

/** 候補者について書く自由記述。個人番号に見える数字の並びを拒否する。 */
function freeText(max: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !containsIndividualNumber(value), "individual number is not collected")
}

/** 自由記述に添える案内。法令が収集を禁じる項目を書かないよう求める。 */
const FREE_TEXT_GUIDANCE =
  "Do not record race, ethnicity, social status, family origin, registered domicile, birthplace, beliefs, religion, political views, union membership, health, disability, family details, or the individual number. Record only what the selection needs."
export const freeTextRules = Object.freeze({
  containsIndividualNumber,
  freeText,
  FREE_TEXT_GUIDANCE,
})
