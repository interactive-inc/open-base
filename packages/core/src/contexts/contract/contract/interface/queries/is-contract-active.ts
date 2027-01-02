import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadContractTerms } from "@open-base/core/contract/contract/interface/queries/read-contract-terms"

type Props = Readonly<{
  contract: Readonly<{ id: string; revision: number }>
  counterpartyId: string
  date: string
}>

/**
 * 指定の版がその取引先と締結した契約で、その日に契約の条件が効いているか。先に合意した更新や、先の日の解約を記録した後も、その日まで
 * は前の条件が続く。締結前の版を指していれば、その後に締結していても、合意していない内容を指すので false。
 */
export class IsContractActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    const found = await new ReadContractTerms(this.c).execute({ id: props.contract.id })

    return (
      found !== null &&
      found.terms.isConcludedWith(props.contract.revision, props.counterpartyId) &&
      found.terms.over(props.date, props.date) !== null
    )
  }
}
