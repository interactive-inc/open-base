import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsCustomerContract } from "@open-base/core/commerce/contract/interface/queries/is-customer-contract"
import { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import { IsCustomerProject } from "@open-base/core/work/project/interface/queries/is-customer-project"

type Props = Readonly<{
  basis: Readonly<{ type: "order" | "project" | "contract"; id: string }>
  counterpartyId: string
}>

/**
 * 受注、案件、契約のどれかを、その相手への請求の元にできるか。受注は取り消していないもの、案件は取り消していないもの、契約は
 * 締結したもので、どれも相手が同じときだけ真を返す。無い記録と、相手の違う記録は区別しない。
 */
export async function isSaleBasisUsable(context: Context, props: Props) {
  switch (props.basis.type) {
    case "order": {
      const order = await new ReadOrderAgreement(context).execute({ id: props.basis.id })

      return order?.agreement.customer_id === props.counterpartyId
    }
    case "project":
      return new IsCustomerProject(context).execute({
        id: props.basis.id,
        customerId: props.counterpartyId,
      })
    case "contract":
      return new IsCustomerContract(context).execute({
        id: props.basis.id,
        counterpartyId: props.counterpartyId,
      })
  }
}
