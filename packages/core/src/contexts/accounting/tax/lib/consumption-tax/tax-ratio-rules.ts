import { z } from "zod"

export type TaxRatio = z.infer<typeof taxRatioSchema>
/** 端数処理。切り捨て、切り上げ、四捨五入。 */
export type TaxRounding = (typeof TAX_ROUNDINGS)[number]

/**
 * 税率と控除の割合を表す有理数。0.78%や101分の100を浮動小数点にすると誤差が積み上がるため、
 * 分子と分母の整数で持つ。
 */
const taxRatioSchema = z.strictObject({
  numerator: z.number().int().min(0).max(1_000_000),
  denominator: z.number().int().min(1).max(1_000_000),
})

const TAX_ROUNDINGS = ["floor", "ceil", "half_up"] as const

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

/** 約分した形。同じ税率を同じ値として比べるために使う。 */
function reduceTaxRatio(ratio: TaxRatio): TaxRatio {
  const divisor = gcd(ratio.numerator, ratio.denominator)
  return { numerator: ratio.numerator / divisor, denominator: ratio.denominator / divisor }
}

/** 百分率の表示。10%は10、0.78%は0.78。表示だけに使い、計算には使わない。 */
function taxRatioPercent(ratio: TaxRatio) {
  return Number(((ratio.numerator * 100) / ratio.denominator).toFixed(4))
}

/** 0以上の整数の割り算を、指定の端数処理で整数にする。 */
function divideRounded(numerator: bigint, denominator: bigint, rounding: TaxRounding) {
  if (numerator < 0n || denominator <= 0n) {
    throw new RangeError("tax_division_out_of_range")
  }
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  if (remainder === 0n || rounding === "floor") {
    return quotient
  }
  if (rounding === "ceil") {
    return quotient + 1n
  }
  return remainder * 2n >= denominator ? quotient + 1n : quotient
}
export const taxRatioRules = Object.freeze({
  taxRatioSchema,
  TAX_ROUNDINGS,
  reduceTaxRatio,
  taxRatioPercent,
  divideRounded,
})
