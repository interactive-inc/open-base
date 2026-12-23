import { z } from "zod"

/** 数字だけの問い合わせ値（APIは文字列で受ける）。 */
export const numericText = z.union([
  z.number().int().nonnegative(),
  z.string().regex(/^(0|[1-9]\d*)$/),
])
