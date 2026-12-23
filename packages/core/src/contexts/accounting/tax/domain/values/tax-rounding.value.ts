type Props = Readonly<{ mode: "floor" | "ceil" | "half_up" }>

/** 税額の端数処理。切り捨て、切り上げ、四捨五入。税率ごとに一回だけ行う。 */
export class TaxRoundingValue {
  readonly mode

  constructor(props: Props) {
    this.mode = props.mode
    Object.freeze(this)
  }

  /** 0以上の整数の割り算を整数にする。浮動小数点を通すと一円ずれるので、bigintのまま割る。 */
  divide(numerator: bigint, denominator: bigint) {
    if (numerator < 0n || denominator <= 0n) {
      throw new RangeError("tax_division_out_of_range")
    }

    const quotient = numerator / denominator
    const remainder = numerator % denominator

    if (remainder === 0n || this.mode === "floor") {
      return quotient
    }

    if (this.mode === "ceil") {
      return quotient + 1n
    }

    return remainder * 2n >= denominator ? quotient + 1n : quotient
  }
}
