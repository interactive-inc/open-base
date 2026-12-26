import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Price = {
  currency: string
  /** 価格表。省くと標準価格になる。 */
  price_list_id?: string | undefined
  amount_minor: number
  starts_on: string
  ends_on: string | null
}

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  /** 会社が付ける商品コード。付けないなら省く。 */
  code?: string | undefined
  description?: string | undefined
  type: "service" | "product"
  status: "active" | "inactive"
  available_from?: string | undefined
  available_through?: string | undefined
  plans?:
    | {
        id: string
        name: string
        prices: Price[]
      }[]
    | undefined
  reason?: string | undefined
}>

/**
 * 利用者が送る商品・サービスの一つの版。料金の期間は同じ通貨と価格表で重ならず、提供の期間は始まりが終わりを越えない。
 */
export class OfferingChangeValue {
  /** 一覧と帳票に一行で出すので、200字まで。 */
  private static readonly nameSchema = z.string().trim().min(1).max(200)

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: OfferingChangeValue.nameSchema,
      code: OfferingChangeValue.nameSchema.optional(),
      description: z.string().trim().min(1).optional(),
      type: z.enum(["product", "service"]),
      available_from: z.iso.date().optional(),
      available_through: z.iso.date().optional(),
      plans: z
        .array(
          z.strictObject({
            id: z.uuid().lowercase(),
            name: OfferingChangeValue.nameSchema,
            prices: z
              .array(
                z.strictObject({
                  currency: z.string().regex(/^[A-Z]{3}$/),
                  price_list_id: z.uuid().lowercase().optional(),
                  amount_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
                  starts_on: z.iso.date(),
                  ends_on: z.iso.date().nullable(),
                }),
              )
              .min(1)
              .refine(
                (prices) => OfferingChangeValue.hasSeparatePeriods(prices),
                "invalid or overlapping prices",
              ),
          }),
        )
        .refine((plans) => new Set(plans.map((p) => p.id)).size === plans.length, "duplicate plan")
        .optional(),
      status: z.enum(["active", "inactive"]),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(3000).optional(),
    })
    .refine(
      (item) =>
        !item.available_from ||
        !item.available_through ||
        item.available_from <= item.available_through,
      "invalid availability dates",
    )

  readonly id
  readonly expected_revision
  readonly name
  readonly code?
  readonly description?
  readonly type
  readonly status
  readonly available_from?
  readonly available_through?
  readonly plans?
  readonly reason?

  constructor(props: Props) {
    const change = OfferingChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.name = change.name
    this.code = change.code
    this.description = change.description
    this.type = change.type
    this.status = change.status
    this.available_from = change.available_from
    this.available_through = change.available_through
    this.plans = change.plans
    this.reason = change.reason

    for (const plan of this.plans ?? []) {
      for (const price of plan.prices) {
        Object.freeze(price)
      }

      Object.freeze(plan.prices)
      Object.freeze(plan)
    }

    Object.freeze(this.plans)
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** どれかの料金が指す価格表。 */
  get priceListIds() {
    return [
      ...new Set(
        (this.plans ?? []).flatMap((plan) =>
          plan.prices.flatMap((price) => price.price_list_id ?? []),
        ),
      ),
    ]
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OfferingChangeValue) {
    return sameJson(this, other)
  }

  /** 料金の期間が始まりより前に終わらず、同じ通貨と価格表で重ならないか。始まりの順に並べ、隣どうしを比べる。 */
  static hasSeparatePeriods(this: void, prices: readonly Price[]) {
    const tableOf = (price: Price) => `${price.currency} ${price.price_list_id ?? ""}`

    const sorted = prices.toSorted(
      (a, b) => tableOf(a).localeCompare(tableOf(b)) || a.starts_on.localeCompare(b.starts_on),
    )

    return sorted.every((price, index) => {
      const next = sorted[index + 1]

      return (
        (price.ends_on === null || price.starts_on <= price.ends_on) &&
        (next === undefined ||
          tableOf(next) !== tableOf(price) ||
          (price.ends_on !== null && price.ends_on < next.starts_on))
      )
    })
  }
}
