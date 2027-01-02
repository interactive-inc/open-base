import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadContractTerms } from "@open-base/core/contract/contract/interface/queries/read-contract-terms"
import { z } from "zod"

type Props = Readonly<{
  id: string
  revision: number
  customerId: string
  currency: string
  date: string
}>

const pricing = z.object({ currency: z.string().optional() })

/** 受注を確定する日に条件が効いている顧客契約の版だけを結ぶ。同時変更があれば受注も保存しない。 */
export class AuthorizeOrderContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const found = await new ReadContractTerms(this.c).execute({ id: props.id })
    const version = found?.terms.over(props.date, props.date)

    if (
      !found ||
      !version ||
      version.revision !== props.revision ||
      version.counterparty_id !== props.customerId ||
      version.counterparty_role !== "customer" ||
      version.concluded_on === null ||
      version.concluded_on > props.date ||
      (pricing.parse(JSON.parse(version.pricing)).currency ?? props.currency) !== props.currency
    ) {
      return null
    }

    return { ...props, guard: found.guard }
  }
}
