import { groupBy } from "@open-base/core/lib/utils"
import { EntryChangeValue } from "@open-base/core/ledger/journal/domain/values/entry-change.value"

type Ratio = Readonly<{ numerator: number; denominator: number }>

/** 課税の組ごとの、控除できる割合。組は税率ごとに端数処理した順に並ぶ。 */
type Deduction = Readonly<{
  portions: readonly Readonly<{ inclusive_minor: number; ratio: Ratio }>[]
}>

type Group = Readonly<{
  kind: string
  tax_minor: number
  total_minor: number
  lines: readonly number[]
}>

type Props = Readonly<{
  entry: EntryChangeValue
  /** 借方の課税の行を計算した結果の組。 */
  groups: readonly Group[]
  deductions: readonly Deduction[]
  /** 仮払消費税の科目。 */
  account: string
}>

/**
 * 税込で起こした仕入の下書きから、控除できる消費税を仮払消費税へ分ける。控除できない額は費用か資産に残す。
 * 課税の行は税込のまま変えず、同じ科目、案件、部門の貸方へ税額を戻すので、区分ごとの税額の計算は変わらない。
 */
export class SeparateInputTaxService {
  separateInputTax(props: Props) {
    const moved = props.groups
      .filter((group) => group.kind === "taxable")
      .flatMap((group, index) => this.allocate(props, group, props.deductions[index]))
      .filter((item) => item.amount > 0)

    if (moved.length === 0) {
      return props.entry
    }

    const credits = [
      ...groupBy(moved, (item) =>
        JSON.stringify([item.line.account_code, item.line.project_id, item.line.organization_id]),
      ).values(),
    ].map((items) => this.transfer("credit", items[0]!.line, this.sum(items)))

    const debits = [...groupBy(moved, (item) => item.line.organization_id).values()].map((items) =>
      this.transfer(
        "debit",
        { account_code: props.account, organization_id: items[0]!.line.organization_id },
        this.sum(items),
      ),
    )

    return new EntryChangeValue({
      ...props.entry,
      lines: [...props.entry.lines, ...debits, ...credits],
    })
  }

  /** 組の控除できる税額を、行の税込の額の比で分ける。累計の差を取るので、行を足すと組の額に戻る。 */
  private allocate(props: Props, group: Group, deduction: Deduction | undefined) {
    const deductible = (deduction?.portions ?? []).reduce(
      (sum, portion) =>
        sum +
        (BigInt(group.tax_minor) *
          BigInt(portion.inclusive_minor) *
          BigInt(portion.ratio.numerator)) /
          (BigInt(group.total_minor) * BigInt(portion.ratio.denominator)),
      0n,
    )

    const lines = group.lines.flatMap((index) => props.entry.lines[index] ?? [])

    return lines.map((line, position) => {
      const before = lines
        .slice(0, position)
        .reduce((sum, item) => sum + BigInt(item.amount_minor), 0n)

      const until = (amount: bigint) => (deductible * amount) / BigInt(group.total_minor)

      return {
        line,
        amount: Number(until(before + BigInt(line.amount_minor)) - until(before)),
      }
    })
  }

  private sum(items: readonly Readonly<{ amount: number }>[]) {
    return items.reduce((sum, item) => sum + item.amount, 0)
  }

  private transfer(
    side: "debit" | "credit",
    line: Readonly<{
      account_code: string
      project_id?: string | undefined
      organization_id?: string | undefined
    }>,
    amount: number,
  ) {
    return {
      side,
      account_code: line.account_code,
      sub_account_code: null,
      amount_minor: amount,
      role: "amount" as const,
      tax: null,
      memo: "仮払消費税を分ける",
      ...(line.project_id === undefined ? {} : { project_id: line.project_id }),
      ...(line.organization_id === undefined ? {} : { organization_id: line.organization_id }),
    }
  }
}
