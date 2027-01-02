import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)
/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/** 第三者提供と受領の相手。社外の組織か人物か、台帳にいない相手の名前と住所。 */
const counterpartySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("organization"), organization_id: id }),
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({
    type: z.literal("text"),
    name: asGiven(200),
    address: asGiven(500).nullable(),
  }),
])

/** 記録の本人。社外の人物、従業員か、本人を特定するに足りる事項の文字。 */
const privacyProvisionSubjectSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
  z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
])

/**
 * 提供の根拠。本人の同意（27条1項、28条1項）、オプトアウトの届出による提供（27条2項）、法令に基づくなどの例外
 * （27条1項各号）、その他。例外による提供は記録の義務が無いが、記録してもよい。
 */
const PRIVACY_LEGAL_BASES = ["consent", "opt_out", "statutory_exception", "other"] as const

/**
 * 記録の作り方（施行規則19条、23条）。提供のたびに作る（each）、継続か反復の提供を一括して作る（bulk）、本人への物品
 * か役務の提供に関する契約書などで代える（contract）。
 */
const PRIVACY_RECORDING_METHODS = ["each", "bulk", "contract"] as const

/**
 * 第三者提供（provided）と第三者からの受領（received）の記録の版。向きは最初の版から変えない。受領では、提供者が
 * どう取得したかの確認（法30条1項2号、施行規則22条）を持つ。保存の期限は施行規則21条と25条で計算して保存する。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  direction: z.enum(["provided", "received"]),
  counterparty: counterpartySchema,
  /** 相手が法人のときの代表者の氏名。 */
  counterparty_representative: asGiven(200).nullable(),
  /** 相手の所在国。ISO 3166-1 の2文字。 */
  country: z.string().regex(/^[A-Z]{2}$/u),
  subjects: distinct(privacyProvisionSubjectSchema, 100),
  data_items: distinct(text(200), 50),
  legal_basis: z.enum(PRIVACY_LEGAL_BASES),
  recording_method: z.enum(PRIVACY_RECORDING_METHODS),
  /** 記録に代えた契約書などの参照。契約書で代えたときだけ持つ。 */
  contract_reference: text(500).nullable(),
  first_provided_on: date,
  last_provided_on: date,
  /** 受領で、提供者が個人データを取得した経緯を確かめた方法と内容。 */
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: text(3000),
    })
    .nullable(),
  /** オプトアウトによる受領で、提供者の届出が公表されていることを確かめたか。 */
  opt_out_published: z.boolean().nullable(),
  reason: text(3000),
})

type Props = Readonly<{
  id: string
  expected_revision: number
  direction: "received" | "provided"
  counterparty:
    | { type: "organization"; organization_id: string }
    | { type: "person"; person_id: string }
    | { type: "text"; name: string; address: string | null }
  counterparty_representative: string | null
  country: string
  subjects: (
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "text"; description: string }
  )[]
  data_items: string[]
  legal_basis: "other" | "consent" | "opt_out" | "statutory_exception"
  recording_method: "each" | "bulk" | "contract"
  contract_reference: string | null
  first_provided_on: string
  last_provided_on: string
  acquisition: { method: "other" | "declaration" | "document"; description: string } | null
  opt_out_published: boolean | null
  reason: string
}>

export class PrivacyProvisionValue {
  /**
   * 第三者提供と受領の記録を保存する年数。個人情報の保護に関する法律施行規則（平成二十八年個人情報保護委員会規則第三号）
   * の21条（提供）と25条（受領）による。契約書などで代えた記録（19条3項、23条3項）は最後の提供か受領の日から1年、一括
   * して作った記録（19条2項ただし書、23条2項ただし書）は最後の日から3年、それ以外は3年。
   */
  private static readonly RETENTION_YEARS: Readonly<Record<Props["recording_method"], number>> = {
    contract: 1,
    bulk: 3,
    each: 3,
  }

  readonly id
  readonly expected_revision
  readonly direction
  readonly counterparty
  readonly counterparty_representative
  readonly country
  readonly subjects
  readonly data_items
  readonly legal_basis
  readonly recording_method
  readonly contract_reference
  readonly first_provided_on
  readonly last_provided_on
  readonly acquisition
  readonly opt_out_published
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.direction = value.direction
    this.counterparty = value.counterparty
    this.counterparty_representative = value.counterparty_representative
    this.country = value.country
    this.subjects = value.subjects
    this.data_items = value.data_items
    this.legal_basis = value.legal_basis
    this.recording_method = value.recording_method
    this.contract_reference = value.contract_reference
    this.first_provided_on = value.first_provided_on
    this.last_provided_on = value.last_provided_on
    this.acquisition = value.acquisition
    this.opt_out_published = value.opt_out_published
    this.reason = value.reason
    Object.freeze(this)
  }

  /**
   * 記録を保存する最後の日。最後の提供か受領の日に年数を足した同じ月日にする。法の「起算して一年を経過する日」より
   * 一日長く、短く数えて早く消すことを避ける。2月29日は翌年の3月1日にし、SQLiteの `date(x, '+N years')` と同じ値になる。
   * 提供のたびに作る記録は、提供の日（記録を作る日）から数える。
   */
  get retainUntil() {
    const day = new Date(`${this.last_provided_on}T00:00:00Z`)

    day.setUTCFullYear(
      day.getUTCFullYear() + PrivacyProvisionValue.RETENTION_YEARS[this.recording_method],
    )

    return day.toISOString().slice(0, 10)
  }
}
