import { ReadContractTerms } from "@open-base/core/contract/contract/interface/queries/read-contract-terms"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"

type Props = Readonly<{
  id: string
  revision: number
  customerId: string
  from: string
  to: string
}>

const amount = z.number().int().nonnegative()
const pricing = z.discriminatedUnion("method", [
  z.object({ method: z.literal("none") }),
  z.object({ method: z.literal("fixed"), currency: z.string(), amount_minor: amount }),
  z.object({
    method: z.literal("recurring"),
    currency: z.string(),
    amount_minor: amount,
    interval: z.enum(["monthly", "quarterly", "yearly"]),
  }),
  z.object({ method: z.literal("unit"), currency: z.string(), unit_minor: amount }),
])

/** 請求する期間に効いている条件を読み、指定の版がその条件と同じかを確かめる。先に合意した更新や変更は、効く日まで当てない。 */
export class ReadInvoiceContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const found = await new ReadContractTerms(this.c).execute({ id: props.id })
    const version = found?.terms.over(props.from, props.to)

    if (
      !found ||
      !version ||
      version.counterparty_id !== props.customerId ||
      version.counterparty_role !== "customer" ||
      !found.terms.agreesWith(props.revision, props.from, props.to)
    ) {
      return null
    }

    const parsed = pricing.safeParse(JSON.parse(version.pricing))

    if (!parsed.success) {
      return null
    }

    return {
      ...props,
      pricing:
        parsed.data.method === "recurring"
          ? { ...parsed.data, anchor: version.starts_on }
          : parsed.data,
      guard: found.guard,
    }
  }
}
