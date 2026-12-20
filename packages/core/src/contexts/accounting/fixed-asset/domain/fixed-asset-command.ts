import { z } from "zod"
import {
  fiscalYearRange,
  inFiscalYear,
} from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

const id = z.uuid().lowercase()
const date = z.iso.date()
const text = (max: number) => z.string().trim().min(1).max(max)

/** 円の整数。浮動小数点の端数を持たない。 */
export const fixedAssetYenSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 申請番号。Systemの申請と判断の番号で、承認を受けた申請だけを使う。 */
export const fixedAssetApplicationNumberSchema = z.number().int().positive().max(2147483647)

/**
 * 償却の方法と税務上の処理の区分。定額法（straight_line）、200%定率法（declining_balance）、
 * 3年で均等に損金にする一括償却資産（lump_sum）、一度に損金にする少額の資産（immediate）、
 * 中小企業者等の少額減価償却資産の特例（immediate_sme）。どれを使うかは導入先が判断する。
 */
export const FIXED_ASSET_METHODS = [
  "straight_line",
  "declining_balance",
  "lump_sum",
  "immediate",
  "immediate_sme",
] as const
export type FixedAssetMethod = (typeof FIXED_ASSET_METHODS)[number]

/** 耐用年数で償却し、帳簿価額に備忘価額を残す方法。 */
export const usesUsefulLife = (method: FixedAssetMethod) =>
  method === "straight_line" || method === "declining_balance"

/**
 * 償却資産の申告での資産の種類。構築物、機械及び装置、船舶、航空機、車両及び運搬具、工具器具備品。
 * 建物、土地、無形の資産、自動車税の対象の車両など申告の対象でない資産は null にする。判断は導入先が行う。
 */
export const PROPERTY_TAX_CLASSES = [
  "structure",
  "machinery",
  "vessel",
  "aircraft",
  "vehicle",
  "tools_furniture",
] as const

/** 事業年度。仕訳と帳簿の年度と同じく、月の初日に始まり月の末日に終わる1か月から12か月。 */
export const fixedAssetFiscalYearSchema = z
  .strictObject({ starts_on: date, ends_on: date })
  .refine((year) => fiscalYearRange(year) !== null, "invalid fiscal year")

/**
 * 他の台帳から移した資産の期首の状態。`on` はこの台帳で最初に償却を記録する事業年度の初日、
 * `accumulated_yen` はその日までの償却累計額、`revised_base_yen` は200%定率法で改定償却率に
 * 切り替えた資産の改定取得価額。
 */
export const fixedAssetOpeningSchema = z.strictObject({
  on: date,
  accumulated_yen: fixedAssetYenSchema,
  revised_base_yen: fixedAssetYenSchema.positive().nullable(),
})

/** 資産の内容。訂正は内容を変えた新しい版にする。 */
export const fixedAssetContentSchema = z.strictObject({
  name: text(200),
  category: text(100),
  acquired_on: date,
  service_started_on: date,
  acquisition_cost_yen: fixedAssetYenSchema.positive(),
  method: z.enum(FIXED_ASSET_METHODS),
  /** 導入先が判定した耐用年数。定額法と200%定率法だけが持つ。 */
  useful_life_years: z.number().int().min(2).max(100).nullable(),
  property_tax_class: z.enum(PROPERTY_TAX_CLASSES).nullable(),
  /** Companyの組織の単位。登録と訂正の時に今日あることを確かめる。 */
  organization_unit_id: id.nullable(),
  /** 所在の市町村と、その中の場所。償却資産の申告は市町村ごとに分ける。 */
  location: z.strictObject({ municipality: text(100), detail: text(200).nullable() }),
  opening: fixedAssetOpeningSchema.nullable(),
  /**
   * 貸付け（主要な事業として行われるものを除く。）の用に供した資産。2022年4月1日以後に取得したものは、
   * 少額の資産、一括償却資産、中小企業者等の特例から外れる。あたるかは導入先が判断し、あたらなければ省く。
   */
  non_core_lending: z.literal(true).optional(),
})
export type FixedAssetContent = z.infer<typeof fixedAssetContentSchema>

/** 内容の中で償却の計算が依る項目。変えると承認と償却の記録の確認が要る。 */
export const BASIS_KEYS = [
  "acquired_on",
  "service_started_on",
  "acquisition_cost_yen",
  "method",
  "useful_life_years",
  "opening",
  "non_core_lending",
] as const satisfies readonly (keyof FixedAssetContent)[]

/** 償却を記録した後は変えない項目。過去の記録がこの値で計算されている。 */
export const FIXED_AFTER_DEPRECIATION_KEYS = [
  "acquired_on",
  "service_started_on",
  "method",
  "opening",
] as const satisfies readonly (keyof FixedAssetContent)[]

/** 除却（disposed）か売却（sold）。日付、売却額、理由と、償却を締める事業年度を持つ。 */
export const fixedAssetDisposalSchema = z.strictObject({
  kind: z.enum(["disposed", "sold"]),
  on: date,
  fiscal_year: fixedAssetFiscalYearSchema,
  proceeds_yen: fixedAssetYenSchema,
  reason: text(1000),
})
export type FixedAssetDisposal = z.infer<typeof fixedAssetDisposalSchema>

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("registered"),
    application_number: fixedAssetApplicationNumberSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("correction_requested") }),
  z.strictObject({
    type: z.literal("corrected"),
    application_number: fixedAssetApplicationNumberSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("disposal_requested") }),
  z.strictObject({
    type: z.literal("disposed"),
    application_number: fixedAssetApplicationNumberSchema,
  }),
  z.strictObject({ type: z.literal("withdrawn") }),
])
export type FixedAssetChange = z.infer<typeof change>

export const fixedAssetFieldsSchema = fixedAssetContentSchema.extend({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 承認を待つ訂正の内容。訂正の申請の版だけが持つ。 */
  correction: fixedAssetContentSchema.nullable(),
  /** 除却と売却の内容。申請の版と記録の版が持つ。 */
  disposal: fixedAssetDisposalSchema.nullable(),
  change,
  reason: text(1000),
})
type FixedAssetFields = z.infer<typeof fixedAssetFieldsSchema>

/** 内容の中で成り立つ規則。供用の日は取得日より前にならず、耐用年数と期首の状態は方法に合う。 */
export function isWellFormedContent(value: FixedAssetContent) {
  const { opening } = value
  const lives = usesUsefulLife(value.method)
  return (
    value.acquired_on <= value.service_started_on &&
    (value.useful_life_years !== null) === lives &&
    (opening === null ||
      (lives &&
        opening.on > value.service_started_on &&
        opening.on.endsWith("-01") &&
        opening.accumulated_yen < value.acquisition_cost_yen &&
        (opening.revised_base_yen === null || value.method === "declining_balance")))
  )
}

const CARRIES = {
  drafted: "none",
  registered: "none",
  correction_requested: "correction",
  corrected: "none",
  disposal_requested: "disposal",
  disposed: "disposal",
  withdrawn: "none",
} as const

/** 版の変更が持つ訂正と除却の内容が揃い、除却の日が供用の日より後で事業年度に入るか。 */
export function isWellFormedFixedAsset(value: FixedAssetFields) {
  const carries = CARRIES[value.change.type]
  const { disposal, correction } = value
  return (
    isWellFormedContent(value) &&
    (correction === null || isWellFormedContent(correction)) &&
    (correction !== null) === (carries === "correction") &&
    (disposal !== null) === (carries === "disposal") &&
    (disposal === null ||
      (disposal.on >= value.service_started_on && inFiscalYear(disposal.fiscal_year, disposal.on)))
  )
}

/**
 * 固定資産の一つの版。登録の下書き（drafted）、登録（registered）、訂正の申請（correction_requested）と
 * 訂正（corrected）、除却と売却の申請（disposal_requested）と記録（disposed）、申請の取り下げ（withdrawn）を
 * `change` で区別する。承認の要る登録と訂正、すべての除却と売却は申請の版を足し、本人以外の承認を受けてから
 * 記録の版を足す。
 */
export const fixedAssetCommandSchema = fixedAssetFieldsSchema.refine(
  isWellFormedFixedAsset,
  "invalid fixed asset",
)
export type FixedAssetCommand = z.infer<typeof fixedAssetCommandSchema>

/** 内容だけを取り出す。 */
export function contentOf(value: FixedAssetContent): FixedAssetContent {
  return fixedAssetContentSchema.parse(
    Object.fromEntries(
      Object.keys(fixedAssetContentSchema.shape).map((key) => [key, Reflect.get(value, key)]),
    ),
  )
}

export const sameContent = (left: FixedAssetContent, right: FixedAssetContent) =>
  JSON.stringify(contentOf(left)) === JSON.stringify(contentOf(right))

/** 指定した項目のどれかが違うか。 */
export const differs = (
  left: FixedAssetContent,
  right: FixedAssetContent,
  keys: readonly (keyof FixedAssetContent)[],
) => keys.some((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]))
