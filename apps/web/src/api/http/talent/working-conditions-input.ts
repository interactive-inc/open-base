import { z } from "zod"
import { WorkingConditionsValue } from "@open-base/core/recruitment/recruitment/domain/values/working-conditions.value"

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

/** 求人と内定で明示する労働条件。二つの依頼が同じ条件を受け取る。 */
export const workingConditionsInputSchema = z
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
    WorkingConditionsValue.hasNonRegularTermsWhenNeeded,
    "non-regular terms are required exactly for part-time or fixed-term work",
  )
