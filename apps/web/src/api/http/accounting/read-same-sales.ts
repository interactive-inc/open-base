import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadOrderLineProjects } from "@open-base/core/delivery/project/interface/queries/read-order-line-projects"
import { ReadProjectOrderLine } from "@open-base/core/delivery/project/interface/queries/read-project-order-line"

type Props = Readonly<{
  basis:
    | Readonly<{ type: "order"; id: string; line_number: number }>
    | Readonly<{ type: "project" | "contract"; id: string }>
}>

/**
 * 元の記録と同じ売上を指す、ほかの記録。受注の明細なら、それを引き受けた案件。案件なら、引き受けた受注の明細。契約は、同じ売上の
 * 受注と案件をたどれないので、いつも空。
 */
export async function readSameSales(context: Context, props: Props) {
  switch (props.basis.type) {
    case "order": {
      const projects = await new ReadOrderLineProjects(context).execute({
        orderId: props.basis.id,
        lineNumber: props.basis.line_number,
      })

      return projects.map((id) => ({ type: "project" as const, id }))
    }
    case "project": {
      const line = await new ReadProjectOrderLine(context).execute({ projectId: props.basis.id })

      return line
        ? [{ type: "order" as const, id: line.order_id, line_number: line.line_number }]
        : []
    }
    case "contract":
      return []
  }
}
