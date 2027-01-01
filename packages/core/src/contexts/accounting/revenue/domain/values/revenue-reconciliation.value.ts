import { UnprocessableError } from "@open-base/core/lib/errors"

type Props = Readonly<{
  totals: ReadonlyArray<
    Readonly<{ currency: string; price_basis: "exclusive" | "inclusive"; recorded_minor: number }>
  >
}>

/** 円の税抜で仕訳を付ける会社だけが使う。通貨換算や税額の推定で差を埋めない。 */
export class RevenueReconciliationValue {
  private readonly recorded: bigint | null

  constructor(props: Props) {
    this.recorded = props.totals.some(
      (row) =>
        row.recorded_minor !== 0 && (row.currency !== "JPY" || row.price_basis !== "exclusive"),
    )
      ? null
      : props.totals.reduce((sum, row) => sum + BigInt(row.recorded_minor), 0n)

    Object.freeze(this)
  }

  compare(posted: number) {
    if (this.recorded === null) {
      return {
        status: "not_comparable",
        journal_minor: posted,
        recorded_minor: null,
        difference_minor: null,
      } as const
    }

    const difference = BigInt(posted) - this.recorded

    if (!Number.isSafeInteger(Number(difference)) || !Number.isSafeInteger(Number(this.recorded))) {
      return new UnprocessableError("revenue_amount_out_of_range")
    }

    return {
      status: difference === 0n ? "matched" : "difference",
      journal_minor: posted,
      recorded_minor: Number(this.recorded),
      difference_minor: Number(difference),
    } as const
  }
}
