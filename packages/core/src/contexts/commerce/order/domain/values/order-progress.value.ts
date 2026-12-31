type Props = Readonly<{
  currency: string
  taxBasis: "exclusive" | "inclusive"
  orderedMinor: number | null
  recognizedMinor: number | null
  invoicedMinor: number | null
  receivedMinor: number | null
}>

/** 同じ対象、通貨、税の扱い、基準日時でそろえた累計。訂正は差額を含める。 */
export class OrderProgressValue {
  readonly currency
  readonly taxBasis
  readonly orderedMinor
  readonly recognizedMinor
  readonly invoicedMinor
  readonly receivedMinor
  readonly backlogMinor
  readonly uncollectedMinor

  constructor(props: Props) {
    if (
      !/^[A-Z]{3}$/u.test(props.currency) ||
      (props.taxBasis !== "exclusive" && props.taxBasis !== "inclusive")
    ) {
      throw new RangeError("Invalid amount basis")
    }

    this.currency = props.currency
    this.taxBasis = props.taxBasis
    this.orderedMinor = props.orderedMinor
    this.recognizedMinor = props.recognizedMinor
    this.invoicedMinor = props.invoicedMinor
    this.receivedMinor = props.receivedMinor
    this.backlogMinor = this.balance(this.orderedMinor, this.recognizedMinor)
    this.uncollectedMinor = this.balance(this.invoicedMinor, this.receivedMinor)
    Object.freeze(this)
  }

  private balance(amount: number | null, applied: number | null): number | null {
    if (
      (amount !== null && !Number.isSafeInteger(amount)) ||
      (applied !== null && !Number.isSafeInteger(applied))
    ) {
      throw new RangeError("Amount outside integer range")
    }

    if (amount === null || applied === null) {
      return null
    }

    const difference = amount - applied

    if (!Number.isSafeInteger(difference)) {
      throw new RangeError("Amount outside integer range")
    }

    return difference
  }
}
