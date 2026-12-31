import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Ratio = { numerator: number; denominator: number }

type Props = Readonly<{
  issuer: {
    name: string
    registration_number: string | null
    profile: { id: string; revision: number }
  }
  tax: {
    currency: "JPY"
    price_basis: "exclusive" | "inclusive"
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
}>

/**
 * 下書きと訂正の版で、消費税の公開操作で求めて請求書の版に固定した発行者と税額。交付と取消の版は
 * そのまま引き継ぐので、規則の版を足しても変わらない。
 */
export class InvoiceTaxingValue {
  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")
  private static readonly amount = z
    .number()
    .int()
    .min(-Number.MAX_SAFE_INTEGER)
    .max(Number.MAX_SAFE_INTEGER)
  private static readonly token = z.string().regex(/^[a-z][a-z_]{0,39}$/)
  private static readonly ratio = z.strictObject({
    numerator: z.number().int().min(0),
    denominator: z.number().int().min(1),
  })

  /** 税率ごと（課税でない明細は区分ごと）に一回だけ端数処理した組。`lines` は明細の番号（0から）。 */
  private static readonly group = z.strictObject({
    kind: InvoiceTaxingValue.token,
    reduced: z.boolean(),
    rate: InvoiceTaxingValue.ratio.nullable(),
    rate_percent: z.number().nullable(),
    national_rate: InvoiceTaxingValue.ratio.nullable(),
    consideration_minor: InvoiceTaxingValue.amount,
    tax_minor: InvoiceTaxingValue.amount,
    total_minor: InvoiceTaxingValue.amount,
    lines: z.array(z.number().int().min(0)),
  })

  /** 明細ごとに当てた税率と規則の版。軽減税率の対象である旨は `reduced` で示す。 */
  private static readonly line = z.strictObject({
    index: z.number().int().min(0),
    category: InvoiceTaxingValue.token,
    taxed_on: InvoiceTaxingValue.date,
    date_basis: InvoiceTaxingValue.token,
    transitional: z.record(InvoiceTaxingValue.token, z.string().min(1).max(40)).nullable(),
    rule_version: InvoiceTaxingValue.date,
    rate: InvoiceTaxingValue.ratio.nullable(),
    reduced: z.boolean(),
  })

  private static readonly schema = z.strictObject({
    /**
     * 請求書の発行者。登録の履歴がない免税の自社には番号を付けない。自社の消費税の登録情報の名称と、交付の日に効力のある登録番号と、読んだ登録情報の版。
     * 交付の版では、登録情報の版が変わっていないことを保存の前に確かめる。
     */
    issuer: z.strictObject({
      name: z.string().trim().min(1).max(200),
      registration_number: z
        .string()
        .regex(/^T\d{13}$/)
        .nullable(),
      profile: z.strictObject({ id: z.uuid(), revision: z.number().int().min(1) }),
    }),
    tax: z.strictObject({
      currency: z.literal("JPY"),
      price_basis: z.enum(["exclusive", "inclusive"]),
      rounding: z.enum(["floor", "ceil", "half_up"]),
      groups: z.array(InvoiceTaxingValue.group).min(1),
      consideration_minor: InvoiceTaxingValue.amount,
      tax_minor: InvoiceTaxingValue.amount,
      total_minor: InvoiceTaxingValue.amount,
      lines: z.array(InvoiceTaxingValue.line).min(1),
      rule_versions: z.array(InvoiceTaxingValue.date),
    }),
  })

  readonly issuer
  readonly tax

  constructor(props: Props) {
    const fields = InvoiceTaxingValue.schema.parse(props)

    this.issuer = fields.issuer
    this.tax = fields.tax
    Object.freeze(this)
  }

  /** 計算の結果を確かめて組み立てる。形が合わなければ、請求書の明細と照合できないものとして断る。 */
  static from(input: unknown) {
    const parsed = InvoiceTaxingValue.schema.safeParse(input)

    return parsed.success
      ? new InvoiceTaxingValue(parsed.data)
      : new ConflictError("invoice_tax_mismatch")
  }

  /** 組を足すと請求書の合計になり、税抜の額と税額を足すと税込の額になるか。 */
  get isBalanced() {
    const groups = this.tax.groups

    return (
      InvoiceTaxingValue.sum(groups.map((group) => group.consideration_minor)) ===
        BigInt(this.tax.consideration_minor) &&
      InvoiceTaxingValue.sum(groups.map((group) => group.tax_minor)) ===
        BigInt(this.tax.tax_minor) &&
      InvoiceTaxingValue.sum(groups.map((group) => group.total_minor)) ===
        BigInt(this.tax.total_minor) &&
      BigInt(this.tax.consideration_minor) + BigInt(this.tax.tax_minor) ===
        BigInt(this.tax.total_minor)
    )
  }

  /** この請求書から、税率の組ごとに既に返した額と合わせて、組の税込の額を超えずに返せるか。 */
  allowsReturn(next: InvoiceTaxingValue, returned: readonly InvoiceTaxingValue[]) {
    const limits = new Map(
      this.tax.groups.map((group) => [InvoiceTaxingValue.keyOf(group), BigInt(group.total_minor)]),
    )

    for (const group of returned.flatMap((taxing) => taxing.tax.groups)) {
      const key = InvoiceTaxingValue.keyOf(group)

      limits.set(key, (limits.get(key) ?? 0n) - BigInt(group.total_minor))
    }

    return next.tax.groups.every((group) => {
      const limit = limits.get(InvoiceTaxingValue.keyOf(group))

      return limit !== undefined && BigInt(group.total_minor) <= limit
    })
  }

  /** 税率の組を一つに決める鍵。分母の違う同じ税率を同じ組とみなすため、約分して比べる。 */
  private static keyOf(group: Readonly<{ kind: string; reduced: boolean; rate: Ratio | null }>) {
    if (group.rate === null) {
      return `${group.kind}:${group.reduced}:-`
    }

    const divisor =
      InvoiceTaxingValue.commonDivisor(group.rate.numerator, group.rate.denominator) || 1

    return `${group.kind}:${group.reduced}:${group.rate.numerator / divisor}/${group.rate.denominator / divisor}`
  }

  private static commonDivisor(a: number, b: number): number {
    return b === 0 ? a : InvoiceTaxingValue.commonDivisor(b, a % b)
  }

  /** 数のまま足すと上限に近い額で丸められるため、BigIntで足す。 */
  private static sum(amounts: readonly number[]) {
    return amounts.reduce((total, amount) => total + BigInt(amount), 0n)
  }
}
