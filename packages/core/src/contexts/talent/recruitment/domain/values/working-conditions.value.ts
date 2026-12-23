import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  employer: string
  duties: string
  duties_scope: string
  work_place: string
  work_place_scope: string
  contract:
    | { type: "indefinite" }
    | {
        type: "fixed"
        term: string
        renewal: string
        renewal_limit: string | null
        conversion: string | null
      }
  part_time: boolean
  dispatch: boolean
  trial_period: string | null
  hours: string
  holidays: string
  wages: string
  insurance: string
  smoking: string
  non_regular: {
    pay_raise: boolean
    retirement_allowance: boolean
    bonus: boolean
    consultation_contact: string
    treatment_explanation: string
  } | null
}>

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
    (value) => WorkingConditionsValue.hasNonRegularTermsWhenNeeded(value),
    "non-regular terms are required exactly for part-time or fixed-term work",
  )

/** 差を比べる項目。示した順に並べる。 */
const FIELDS = [
  "employer",
  "duties",
  "duties_scope",
  "work_place",
  "work_place_scope",
  "contract",
  "part_time",
  "dispatch",
  "trial_period",
  "hours",
  "holidays",
  "wages",
  "insurance",
  "smoking",
  "non_regular",
] as const

/**
 * 募集と内定で明示する労働条件（職業安定法5条の3、労働基準法15条）。文章で持ち、
 * 賃金や時間の計算はしない。業務と就業場所は変更の範囲とともに持つ。
 */
export class WorkingConditionsValue {
  readonly employer
  readonly duties
  readonly duties_scope
  readonly work_place
  readonly work_place_scope
  readonly contract
  readonly part_time
  readonly dispatch
  readonly trial_period
  readonly hours
  readonly holidays
  readonly wages
  readonly insurance
  readonly smoking
  readonly non_regular

  constructor(props: Props) {
    const value = schema.parse(props)

    this.employer = value.employer
    this.duties = value.duties
    this.duties_scope = value.duties_scope
    this.work_place = value.work_place
    this.work_place_scope = value.work_place_scope
    this.contract = value.contract
    this.part_time = value.part_time
    this.dispatch = value.dispatch
    this.trial_period = value.trial_period
    this.hours = value.hours
    this.holidays = value.holidays
    this.wages = value.wages
    this.insurance = value.insurance
    this.smoking = value.smoking
    this.non_regular = value.non_regular
    Object.freeze(this)
  }

  /** 短時間か有期で雇うときだけ、その雇い方の明示事項を持つか。 */
  static hasNonRegularTermsWhenNeeded(
    this: void,
    value: Readonly<{ part_time: boolean; contract: { type: string }; non_regular: object | null }>,
  ) {
    return (value.part_time || value.contract.type === "fixed") === (value.non_regular !== null)
  }

  /** 募集で示した条件と違う項目の名前。内定の時に差を示すために使う。 */
  differencesFrom(shown: WorkingConditionsValue) {
    return FIELDS.filter((key) => !sameJson(shown[key], this[key]))
  }
}
