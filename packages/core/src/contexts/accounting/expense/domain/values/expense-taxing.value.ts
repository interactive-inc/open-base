import { ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Ratio = { numerator: number; denominator: number }

type Props = Readonly<{
  supplier: {
    status: "registered" | "unregistered"
    registration_number: string | null
    basis: "profile" | "receipt"
    profile: { id: string; revision: number } | null
  }
  tax: {
    currency: "JPY"
    price_basis: "inclusive"
    rounding: "floor" | "ceil" | "half_up"
    groups: {
      kind: string
      reduced: boolean
      rate: Ratio | null
      rate_percent: number | null
      national_rate: Ratio | null
      consideration_minor: number
      tax_minor: number
      total_minor: number
      lines: number[]
    }[]
    consideration_minor: number
    tax_minor: number
    total_minor: number
    lines: {
      index: number
      category: string
      taxed_on: string
      date_basis: string
      transitional: Record<string, string> | null
      rule_version: string
      rate: Ratio | null
      reduced: boolean
    }[]
    rule_versions: string[]
  }
  deductions: {
    group: number
    rule_version: string
    cap_version: string | null
    reason: "registered" | "unregistered" | "records_missing" | "not_taxable"
    portions: { inclusive_minor: number; ratio: Ratio }[]
  }[]
  tax_period: { year_starts_on?: string; starts_on: string; prior_inclusive_minor: number } | null
}>

/** 下書きと訂正の版で、消費税の公開操作で求めた支払先の登録、税額、控除の割合。承認の後の版はそのまま引き継ぐ。 */
export class ExpenseTaxingValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly amount = z
    .number()
    .int()
    .min(-Number.MAX_SAFE_INTEGER)
    .max(Number.MAX_SAFE_INTEGER)
  private static readonly minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)
  private static readonly ratio = z.strictObject({
    numerator: z.number().int().min(0),
    denominator: z.number().int().min(1),
  })

  /** 税率ごと（課税でない明細は区分ごと）に一回だけ端数処理した組。`lines` は明細の番号（0から）。 */
  private static readonly group = z.strictObject({
    kind: ExpenseTaxingValue.token,
    reduced: z.boolean(),
    rate: ExpenseTaxingValue.ratio.nullable(),
    rate_percent: z.number().nullable(),
    national_rate: ExpenseTaxingValue.ratio.nullable(),
    consideration_minor: ExpenseTaxingValue.amount,
    tax_minor: ExpenseTaxingValue.amount,
    total_minor: ExpenseTaxingValue.amount,
    lines: z.array(z.number().int().min(0)),
  })

  /** 明細ごとに当てた税率と規則の版。 */
  private static readonly line = z.strictObject({
    index: z.number().int().min(0),
    category: ExpenseTaxingValue.token,
    taxed_on: ExpenseTaxingValue.date,
    date_basis: ExpenseTaxingValue.token,
    transitional: z.record(ExpenseTaxingValue.token, z.string().min(1).max(40)).nullable(),
    rule_version: ExpenseTaxingValue.date,
    rate: ExpenseTaxingValue.ratio.nullable(),
    reduced: z.boolean(),
  })

  /**
   * 領収書の税込の記載から税率ごとに一回だけ端数処理して割り戻した税額。`rounding` は領収書に書かれた税額を
   * 再現する端数処理で、書かれていなければ切り捨て。
   */
  private static readonly tax = z.strictObject({
    currency: z.literal("JPY"),
    price_basis: z.literal("inclusive"),
    rounding: z.enum(["floor", "ceil", "half_up"]),
    groups: z.array(ExpenseTaxingValue.group).min(1),
    consideration_minor: ExpenseTaxingValue.amount,
    tax_minor: ExpenseTaxingValue.amount,
    total_minor: ExpenseTaxingValue.amount,
    lines: z.array(ExpenseTaxingValue.line).min(1),
    rule_versions: z.array(ExpenseTaxingValue.date),
  })

  /**
   * 支払先が支払った日に適格請求書の発行者だったか。領収書に登録番号が無ければ登録の無い相手とする。
   * `basis` が `profile` なら取引先の消費税の登録情報で登録の期間を確かめた結果、`receipt` なら領収書の
   * 登録番号の形だけを確かめた結果。
   */
  private static readonly supplier = z
    .strictObject({
      status: z.enum(["registered", "unregistered"]),
      registration_number: z
        .string()
        .regex(/^T\d{13}$/)
        .nullable(),
      basis: z.enum(["profile", "receipt"]),
      profile: z
        .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
        .nullable(),
    })
    .refine(
      (supplier) =>
        (supplier.status === "registered") === (supplier.registration_number !== null) &&
        (supplier.basis === "profile") === (supplier.profile !== null),
      "inconsistent supplier",
    )

  /**
   * 課税の組ごとの控除できる割合。割合と上限の中と外の額だけを示し、控除する税額の計算と特例の選択は
   * 導入先が行う。`group` は税額の組の番号（0から）。
   */
  private static readonly deduction = z.strictObject({
    group: z.number().int().min(0),
    rule_version: ExpenseTaxingValue.date,
    cap_version: ExpenseTaxingValue.date.nullable(),
    reason: z.enum(["registered", "unregistered", "records_missing", "not_taxable"]),
    portions: z
      .array(
        z.strictObject({
          inclusive_minor: ExpenseTaxingValue.minor,
          ratio: ExpenseTaxingValue.ratio,
        }),
      )
      .min(1)
      .max(2),
  })

  private static readonly schema = z.strictObject({
    supplier: ExpenseTaxingValue.supplier,
    tax: ExpenseTaxingValue.tax,
    deductions: z.array(ExpenseTaxingValue.deduction).max(20),
    /**
     * 登録の無い相手からの仕入の上限を数えた課税期間。`prior_inclusive_minor` は、同じ年または事業年度に同じ
     * 取引先へ立て替えた他の対象仕入の税込の合計。取引先を指さない経費は0円で数える。
     */
    tax_period: z
      .strictObject({
        year_starts_on: ExpenseTaxingValue.date.optional(),
        starts_on: ExpenseTaxingValue.date,
        prior_inclusive_minor: ExpenseTaxingValue.minor,
      })
      .nullable(),
  })

  readonly supplier
  readonly tax
  readonly deductions
  readonly tax_period

  constructor(props: Props) {
    const fields = ExpenseTaxingValue.schema.parse(props)

    this.supplier = fields.supplier
    this.tax = fields.tax
    this.deductions = fields.deductions
    this.tax_period = fields.tax_period
    Object.freeze(this)
  }

  /** 上限の金額は課税期間の初日で選び、合算は短縮しても年または事業年度の初日から行う。 */
  static period(spentOn: string, monthDay: string | null, months = "12") {
    if (!monthDay || !["1", "3", "12"].includes(months)) {
      return null
    }

    const year = Number(spentOn.slice(0, 4)) - Number(monthDay > spentOn.slice(5))
    const annual = `${year}-${monthDay}`

    if (months === "12") {
      return { starts_on: annual }
    }

    // 短縮は毎月同じ日付が存在する場合だけ扱う。
    if (Number(monthDay.slice(3)) > 28) {
      return null
    }

    let start = annual

    for (let offset = Number(months); offset < 12; offset += Number(months)) {
      const month = Number(monthDay.slice(0, 2)) - 1 + offset

      const next = new Date(Date.UTC(year, month, Number(monthDay.slice(3))))
        .toISOString()
        .slice(0, 10)

      if (next > spentOn) {
        break
      }

      start = next
    }

    return { year_starts_on: annual, starts_on: start }
  }

  /** 計算の結果を確かめて組み立てる。形が合わなければ、経費の記載と照合できないものとして断る。 */
  static from(input: unknown) {
    const parsed = ExpenseTaxingValue.schema.safeParse(input)

    return parsed.success
      ? new ExpenseTaxingValue(parsed.data)
      : new ConflictError("expense_tax_mismatch")
  }

  /** 組を足すと全体の額になり、税抜の額と税額を足すと税込の額になるか。 */
  get isBalanced() {
    const groups = this.tax.groups

    return (
      ExpenseTaxingValue.sum(groups.map((group) => group.consideration_minor)) ===
        BigInt(this.tax.consideration_minor) &&
      ExpenseTaxingValue.sum(groups.map((group) => group.tax_minor)) ===
        BigInt(this.tax.tax_minor) &&
      ExpenseTaxingValue.sum(groups.map((group) => group.total_minor)) ===
        BigInt(this.tax.total_minor) &&
      BigInt(this.tax.consideration_minor) + BigInt(this.tax.tax_minor) ===
        BigInt(this.tax.total_minor)
    )
  }

  /** 全ての明細が、ちょうど一つの組に入っているか。 */
  coversEachLine(count: number) {
    return sameJson(
      this.tax.groups.flatMap((group) => group.lines).sort((a, b) => a - b),
      Array.from({ length: count }, (_, index) => index),
    )
  }

  /** 登録の無い相手からの課税の仕入があり、控除の上限を課税期間で数えるか。 */
  get countsTowardCap() {
    return this.supplier.status === "unregistered" && this.taxableGroups.length > 0
  }

  /** 課税の組ごとに控除の割合が一つあり、その額を足すと組の税込の額になるか。 */
  get deductsEachTaxableGroup() {
    return (
      sameJson(
        this.deductions.map((deduction) => deduction.group),
        this.taxableGroups,
      ) &&
      this.deductions.every((deduction) => {
        const group = this.tax.groups[deduction.group]

        return (
          group !== undefined &&
          deduction.reason === this.supplier.status &&
          ExpenseTaxingValue.sum(deduction.portions.map((portion) => portion.inclusive_minor)) ===
            BigInt(group.total_minor)
        )
      })
    )
  }

  private get taxableGroups() {
    return this.tax.groups.flatMap((group, index) => (group.kind === "taxable" ? [index] : []))
  }

  /** 数のまま足すと上限に近い額で丸められるため、BigIntで足す。 */
  private static sum(amounts: readonly number[]) {
    return amounts.reduce((total, amount) => total + BigInt(amount), 0n)
  }
}
