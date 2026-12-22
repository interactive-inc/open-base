import { z } from "zod"

export type WorkingConditions = z.infer<typeof schema>

const item = z.string().trim().min(1).max(1000)

/** 有期の契約で明示する期間と更新。2024年4月から更新の上限と無期転換の機会も明示する。 */
const contract = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("indefinite") }),
  z.strictObject({
    type: z.literal("fixed"),
    term: item,
    renewal: item,
    renewal_limit: item.nullable(),
    conversion: item.nullable(),
  }),
])

/** 短時間か有期で雇うときに文書で明示する事項（パートタイム・有期雇用労働法6条）。 */
const nonRegular = z.strictObject({
  pay_raise: z.boolean(),
  retirement_allowance: z.boolean(),
  bonus: z.boolean(),
  consultation_contact: item,
  treatment_explanation: item,
})

/**
 * 募集と内定で明示する労働条件（職業安定法5条の3、労働基準法15条）。文章で持ち、
 * 賃金や時間の計算はしない。業務と就業場所は変更の範囲とともに持つ。
 */
const schema = z
  .strictObject({
    employer: item,
    duties: item,
    duties_scope: item,
    work_place: item,
    work_place_scope: item,
    contract: contract,
    part_time: z.boolean(),
    dispatch: z.boolean(),
    trial_period: item.nullable(),
    hours: item,
    holidays: item,
    wages: item,
    insurance: item,
    smoking: item,
    non_regular: nonRegular.nullable(),
  })
  .refine(
    (value) =>
      (value.part_time || value.contract.type === "fixed") === (value.non_regular !== null),
    "non-regular terms are required exactly for part-time or fixed-term work",
  )

/** 募集で示した条件と内定の条件で、違う項目の名前。内定の時に差を示すために使う。 */
function conditionDifferences(shown: WorkingConditions, offered: WorkingConditions) {
  return (Object.keys(shown) as (keyof WorkingConditions)[]).filter(
    (key) => JSON.stringify(shown[key]) !== JSON.stringify(offered[key]),
  )
}
export const workingConditionsRules = Object.freeze({ schema, conditionDifferences })
