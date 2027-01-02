import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsCustomerContract } from "@open-base/core/contract/contract/interface/queries/is-customer-contract"
import { ReadOrderAgreement } from "@open-base/core/sales/order/interface/queries/read-order-agreement"
import { IsCustomerProject } from "@open-base/core/delivery/project/interface/queries/is-customer-project"

type Props = Readonly<{
  basis:
    | Readonly<{ type: "order"; id: string; line_number?: number }>
    | Readonly<{ type: "project" | "contract"; id: string }>
  counterpartyId: string
}>

/**
 * 受注、案件、契約のどれかを、その相手への請求か売上の元にできるか。受注は取り消していないもの、案件は取り消していないもの、契約は
 * 締結したもので、どれも相手が同じときだけ真を返す。受注の明細の番号（1から）を渡せば、その明細があることも確かめる。無い記録と、
 * 相手の違う記録は区別しない。
 */
export async function isSaleBasisUsable(context: Context, props: Props) {
  switch (props.basis.type) {
    case "order": {
      const order = await new ReadOrderAgreement(context).execute({ id: props.basis.id })

      return (
        order?.agreement.customer_id === props.counterpartyId &&
        (props.basis.line_number ?? 1) <= order.agreement.lines.length
      )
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
