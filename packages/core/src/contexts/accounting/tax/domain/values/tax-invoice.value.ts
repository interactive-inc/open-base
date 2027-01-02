import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { TaxLineValue } from "@open-base/core/accounting/tax/domain/values/tax-line.value"
import type { TaxRateValue } from "@open-base/core/accounting/tax/domain/values/tax-rate.value"
import { TaxRoundingValue } from "@open-base/core/accounting/tax/domain/values/tax-rounding.value"

type Props = Readonly<{
  currency: "JPY"
  /** 明細の金額が税抜か税込か。 */
  price_basis: "exclusive" | "inclusive"
  /** 税率ごとに一回だけ行う端数処理。 */
  rounding: TaxRoundingValue["mode"]
  lines: {
    category: TaxLineValue["category"]
    amount_minor: number
    taxed_on: string
    date_basis: "delivery" | "service_completion" | "original_sale"
    transitional:
      | { type: "subscription"; concluded_on: string; received_on: string }
      | {
          type: "mail_order"
          prepared_on?: string
          preparation_evidence?: string
          presented_on: string
          presentation_evidence?: string
          applied_on: string
        }
      | null
  }[]
}>

/** 同じ税率（課税でない明細は同じ区分）の明細をまとめる組。 */
type Group = {
  kind: TaxLineValue["kind"]
  rate: TaxRateValue | null
  sum: bigint
  lines: number[]
}

/** 一枚の請求書の、消費税を計算する対象。 */
export class TaxInvoiceValue {
  /** 結果に並べる組の順。課税の中は税率の高い順にする。 */
  private static readonly ORDER: Readonly<Record<Group["kind"], number>> = {
    taxable: 0,
    zero_rated: 1,
    exempt: 2,
    out_of_scope: 3,
  }

  private static readonly schema = z.strictObject({
    currency: z.literal("JPY"),
    price_basis: z.enum(["exclusive", "inclusive"]),
    rounding: z.enum(["floor", "ceil", "half_up"]),
    lines: z.array(z.custom<Props["lines"][number]>(TaxLineValue.isValid)).min(1),
  })

  readonly currency
  readonly price_basis
  readonly rounding
  readonly lines

  constructor(props: Props) {
    const fields = TaxInvoiceValue.schema.parse(props)

    this.currency = fields.currency
    this.price_basis = fields.price_basis
    this.rounding = fields.rounding
    this.lines = fields.lines.map((line) => new TaxLineValue(line))
    Object.freeze(this)
  }

  /** ほかの業務から受けた入力を確かめて組み立てる。形が違えば計算しない。 */
  static from(input: unknown) {
    const parsed = TaxInvoiceValue.schema.safeParse(input)

    return parsed.success
      ? new TaxInvoiceValue(parsed.data)
      : new UnprocessableError("tax_input_invalid")
  }

  /**
   * 税額を計算する。明細の取引の日付で税率を選び、税率ごとに対価を合計してから一回だけ端数を処理する。
   * 明細ごとに丸めて足さない（消費税法施行令70条の10）。税率ごとの合計が負になる請求書は、返還の請求書に
   * 分けるよう拒否する。明細ごとに当てた税率と根拠の日付も返し、呼び出し側が後から辿れるようにする。
   */
  calculate() {
    const grouped = this.group()

    if (grouped instanceof ApplicationError) {
      return grouped
    }

    const groups = []

    for (const group of grouped.groups.toSorted(TaxInvoiceValue.compareGroups)) {
      const summary = this.summarize(group)

      if (summary instanceof ApplicationError) {
        return summary
      }

      groups.push(summary)
    }

    const consideration = groups.reduce((sum, it) => sum + BigInt(it.consideration_minor), 0n)
    const tax = groups.reduce((sum, it) => sum + BigInt(it.tax_minor), 0n)
    const total = groups.reduce((sum, it) => sum + BigInt(it.total_minor), 0n)

    if (![consideration, tax, total].every(TaxInvoiceValue.isSafe)) {
      return new UnprocessableError("tax_amount_out_of_range")
    }

    return {
      currency: this.currency,
      price_basis: this.price_basis,
      rounding: this.rounding,
      groups,
      consideration_minor: Number(consideration),
      tax_minor: Number(tax),
      total_minor: Number(total),
      lines: grouped.lines,
      rule_versions: [...new Set(grouped.lines.map((line) => line.rule_version))].toSorted(),
    }
  }

  /** 明細を税率ごとの組に分ける。同じ税率なら規則の版が違っても一つの組にする。 */
  private group() {
    const groups: Group[] = []
    const lines = []

    for (const entry of this.lines.entries()) {
      const line = entry[1]
      const resolved = line.resolveRate()

      if (resolved instanceof ApplicationError) {
        return resolved
      }

      const known = groups.find(
        (group) =>
          group.kind === line.kind &&
          (!group.rate || !resolved.rate || group.rate.equals(resolved.rate)),
      )

      const group = known ?? { kind: line.kind, rate: resolved.rate, sum: 0n, lines: [] }

      if (!known) {
        groups.push(group)
      }

      group.sum += BigInt(line.amount_minor)
      group.lines.push(entry[0])

      lines.push({
        index: entry[0],
        category: line.category,
        taxed_on: line.taxed_on,
        date_basis: line.date_basis,
        transitional: line.transitional,
        rule_version: resolved.version,
        rate: resolved.rate?.rate ?? null,
        reduced: resolved.rate?.reduced ?? false,
      })
    }

    return { groups, lines }
  }

  private static compareGroups(this: void, a: Group, b: Group) {
    if (a.kind !== b.kind) {
      return TaxInvoiceValue.ORDER[a.kind] - TaxInvoiceValue.ORDER[b.kind]
    }

    return a.rate && b.rate ? b.rate.rate.compare(a.rate.rate) : 0
  }

  /** 組の対価の合計と、一回だけ端数処理した税額。 */
  private summarize(group: Group) {
    if (group.sum < 0n) {
      return new UnprocessableError("tax_group_negative")
    }

    const tax = this.taxOf(group)
    const consideration = this.price_basis === "inclusive" ? group.sum - tax : group.sum
    const total = consideration + tax

    if (!TaxInvoiceValue.isSafe(total)) {
      return new UnprocessableError("tax_amount_out_of_range")
    }

    return {
      kind: group.kind,
      reduced: group.rate?.reduced ?? false,
      rate: group.rate?.rate ?? null,
      rate_percent: group.rate?.rate.percent ?? null,
      national_rate: group.rate?.national ?? null,
      /** 税抜の対価の合計。 */
      consideration_minor: Number(consideration),
      tax_minor: Number(tax),
      /** 税込の対価の合計。 */
      total_minor: Number(total),
      lines: group.lines,
    }
  }

  private taxOf(group: Group) {
    if (!group.rate) {
      return 0n
    }

    const rounding = new TaxRoundingValue({ mode: this.rounding })

    return this.price_basis === "exclusive"
      ? group.rate.taxOn(group.sum, rounding)
      : group.rate.taxWithin(group.sum, rounding)
  }

  private static isSafe(this: void, value: bigint) {
    return value <= BigInt(Number.MAX_SAFE_INTEGER)
  }
}
