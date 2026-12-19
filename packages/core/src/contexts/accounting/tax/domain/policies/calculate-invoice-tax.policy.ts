import type { TaxCategory } from "@open-base/core/accounting/tax/domain/catalogs/tax-rate.catalog"
import {
  resolveTaxRate,
  type ResolvedTaxRate,
  type TaxRateFailure,
} from "@open-base/core/accounting/tax/domain/policies/resolve-tax-rate.policy"
import type {
  InvoiceTaxInput,
  TaxLine,
} from "@open-base/core/accounting/tax/domain/schemas/tax-line.schema"
import {
  divideRounded,
  reduceTaxRatio,
  taxRatioPercent,
  type TaxRatio,
  type TaxRounding,
} from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

type GroupKind = "taxable" | "zero_rated" | "exempt" | "out_of_scope"

/** 税率ごと（課税でない明細は区分ごと）に合計した対価と、一回だけ端数処理した税額。 */
export type InvoiceTaxGroup = Readonly<{
  kind: GroupKind
  reduced: boolean
  rate: TaxRatio | null
  rate_percent: number | null
  national_rate: TaxRatio | null
  /** 税抜の対価の合計。 */
  consideration_minor: number
  tax_minor: number
  /** 税込の対価の合計。 */
  total_minor: number
  lines: readonly number[]
}>

/** 明細ごとに当てた税率と根拠の日付。請求書と仕訳に写し、後から根拠を辿れるようにする。 */
export type InvoiceTaxLine = Readonly<
  Pick<TaxLine, "category" | "taxed_on" | "date_basis" | "transitional"> & {
    index: number
    rule_version: string
    rate: TaxRatio | null
    reduced: boolean
  }
>

export type InvoiceTaxResult = Readonly<{
  currency: "JPY"
  price_basis: InvoiceTaxInput["price_basis"]
  rounding: TaxRounding
  groups: readonly InvoiceTaxGroup[]
  consideration_minor: number
  tax_minor: number
  total_minor: number
  lines: readonly InvoiceTaxLine[]
  rule_versions: readonly string[]
}>

export type InvoiceTaxFailure = TaxRateFailure | "tax_group_negative" | "tax_amount_out_of_range"

type Group = { kind: GroupKind; resolved: ResolvedTaxRate; sum: bigint; lines: number[] }

const ORDER: Readonly<Record<GroupKind, number>> = {
  taxable: 0,
  zero_rated: 1,
  exempt: 2,
  out_of_scope: 3,
}

function kindOf(category: TaxCategory): GroupKind {
  if (category === "zero_rated" || category === "exempt" || category === "out_of_scope")
    return category
  return "taxable"
}

function keyOf(kind: GroupKind, resolved: ResolvedTaxRate) {
  if (kind !== "taxable" || !resolved.rate) return kind
  const { rate, national, reduced } = resolved.rate
  const r = reduceTaxRatio(rate)
  const n = reduceTaxRatio(national)
  return `${reduced}:${r.numerator}/${r.denominator}:${n.numerator}/${n.denominator}`
}

/** 明細を税率ごとの組に分ける。同じ税率なら規則の版が違っても一つの組にする。 */
function groupLines(lines: readonly TaxLine[]) {
  const groups = new Map<string, Group>()
  const resolved: InvoiceTaxLine[] = []
  for (const [index, line] of lines.entries()) {
    const rate = resolveTaxRate(line)
    if (typeof rate === "string") return rate
    const kind = kindOf(line.category)
    const key = keyOf(kind, rate)
    const group = groups.get(key) ?? { kind, resolved: rate, sum: 0n, lines: [] }
    group.sum += BigInt(line.amount_minor)
    group.lines.push(index)
    groups.set(key, group)
    const { category, taxed_on, date_basis, transitional } = line
    const tax = { rate: rate.rate?.rate ?? null, reduced: rate.rate?.reduced ?? false }
    resolved.push({
      index,
      category,
      taxed_on,
      date_basis,
      transitional,
      rule_version: rate.version,
      ...tax,
    })
  }
  return { groups: [...groups.values()], lines: resolved }
}

function compareGroups(a: Group, b: Group) {
  if (a.kind !== b.kind) return ORDER[a.kind] - ORDER[b.kind]
  const x = a.resolved.rate?.rate
  const y = b.resolved.rate?.rate
  if (!x || !y) return 0
  return y.numerator * x.denominator - x.numerator * y.denominator
}

/** 組の対価の合計から税額を一回だけ求める。税込の合計は税率の分だけ割り戻す。 */
function taxOf(group: Group, input: InvoiceTaxInput) {
  const rate = group.resolved.rate?.rate
  if (group.kind !== "taxable" || !rate)
    return { consideration: group.sum, tax: 0n, total: group.sum }
  const n = BigInt(rate.numerator)
  const d = BigInt(rate.denominator)
  if (input.price_basis === "exclusive") {
    const tax = divideRounded(group.sum * n, d, input.rounding)
    return { consideration: group.sum, tax, total: group.sum + tax }
  }
  const tax = divideRounded(group.sum * n, d + n, input.rounding)
  return { consideration: group.sum - tax, tax, total: group.sum }
}

const safe = (value: bigint) => value <= BigInt(Number.MAX_SAFE_INTEGER)

function summarize(group: Group, input: InvoiceTaxInput): InvoiceTaxGroup | InvoiceTaxFailure {
  if (group.sum < 0n) return "tax_group_negative"
  const { consideration, tax, total } = taxOf(group, input)
  if (!safe(total)) return "tax_amount_out_of_range"
  const rate = group.resolved.rate
  return {
    kind: group.kind,
    reduced: rate?.reduced ?? false,
    rate: rate?.rate ?? null,
    rate_percent: rate ? taxRatioPercent(rate.rate) : null,
    national_rate: rate?.national ?? null,
    consideration_minor: Number(consideration),
    tax_minor: Number(tax),
    total_minor: Number(total),
    lines: group.lines,
  }
}

/**
 * 一枚の請求書の税額を計算する。明細の取引の日付で税率を選び、税率ごとに対価を合計してから
 * 一回だけ端数を処理する。明細ごとに丸めて足さない（消費税法施行令70条の10）。
 * 税率ごとの合計が負になる請求書は、返還の請求書に分けるよう拒否する。
 */
export function calculateInvoiceTax(input: InvoiceTaxInput): InvoiceTaxResult | InvoiceTaxFailure {
  const grouped = groupLines(input.lines)
  if (typeof grouped === "string") return grouped
  const groups: InvoiceTaxGroup[] = []
  for (const group of grouped.groups.toSorted(compareGroups)) {
    const summary = summarize(group, input)
    if (typeof summary === "string") return summary
    groups.push(summary)
  }
  const sum = (pick: (group: InvoiceTaxGroup) => number) =>
    groups.reduce((total, group) => total + BigInt(pick(group)), 0n)
  const totals = [
    sum((g) => g.consideration_minor),
    sum((g) => g.tax_minor),
    sum((g) => g.total_minor),
  ]
  if (!totals.every(safe)) return "tax_amount_out_of_range"
  const [consideration, tax, total] = totals.map(Number) as [number, number, number]
  const { currency, price_basis, rounding } = input
  return {
    currency,
    price_basis,
    rounding,
    groups,
    consideration_minor: consideration,
    tax_minor: tax,
    total_minor: total,
    lines: grouped.lines,
    rule_versions: [...new Set(grouped.lines.map((line) => line.rule_version))].toSorted(),
  }
}
