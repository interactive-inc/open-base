import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const text = (max: number) => z.string().trim().min(1).max(max)

/** 数量の単位。品目ごとに一つ決め、小文字の英字で書く。 */
const unit = z.string().regex(/^[a-z][a-z0-9_]{0,29}$/u)

/** 在庫の品目の一つの版。 */
export const inventoryItemInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  /** 指す商品と、その版。 */
  offering: z.strictObject({ id, revision: z.number().int().min(1).max(2147483647) }),
  name: text(200),
  code: text(100).nullable(),
  unit,
  /** 在庫の数が負になる入出庫の扱い。省けば拒む。 */
  negative_on_hand: z.enum(["reject", "allow"]).default("reject"),
  /** 評価の方法。移動平均法か総平均法。null なら評価しない。 */
  valuation_method: z.enum(["moving_average", "total_average"]).nullable(),
  status: z.enum(["active", "discontinued"]),
  effective_on: date,
  /** 理由。省ける。書いたときは版に残す。 */
  reason: text(1000).optional(),
})
