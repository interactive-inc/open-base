import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ClientProjectEntity,
  type ReferenceSource,
} from "@open-base/core/work/project/domain/entities/client-project.entity"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"

type Deps = Readonly<{
  clientProjectRepository: ClientProjectRepository
}>

type Props = Readonly<
  (
    | {
        kind: "project"
        name: string
        customer_id: string
        owner_employee_id: string
        description: string
        status: "cancelled" | "planned" | "active" | "completed"
        starts_on: string | null
        due_on: string | null
        planned_minutes: number | null
        remaining_minutes: number | null
        id: string
        expected_revision: number
        allocation?: { order_id: string; line_number: number; quantity: number } | undefined
        offering_id?: string | null | undefined
        objective?: { id: string; revision: number } | undefined
        reason?: string | undefined
      }
    | {
        kind: "effort"
        project_id: string
        worked_on: string
        minutes: number
        status: "void" | "recorded"
        id: string
        expected_revision: number
        reason?: string | undefined
      }
  ) & {
    key: string
    /** 参照を確かめた台帳。外部台帳の記録は、入口が問い合わせて有効と確かめてから渡す。 */
    customerSource: ReferenceSource
    offeringSource: ReferenceSource
    /** 新しく指す取引先が、その日に有効な顧客か。外部台帳の取引先では使わない。 */
    isCustomerActive: boolean
    /** 新しく指す商品・サービスを、その日に提供しているか。外部台帳の商品では使わない。 */
    isOfferingActive: boolean
    /** 新しく指す目標が有効で、記録する人に見えるか。 */
    isObjectiveVisible: boolean
    /** 新しく割り当てる受注の明細。確定している受注か明細が無ければ null。 */
    orderLine: { customer_id: string; offering_id: string; quantity: number } | null
  }
>

/**
 * 案件か工数の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。参照先は新しく指すときだけ
 * 確かめる。受注の割当の合計が明細の数量を超えないことは、保存と同時に確かめる。
 */
export class RecordClientProject {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, [
      "key",
      "customerSource",
      "offeringSource",
      "isCustomerActive",
      "isOfferingActive",
      "isObjectiveVisible",
      "orderLine",
    ])

    const command =
      change.kind === "project" ? { ...change, offering_id: change.offering_id ?? null } : change

    const replay = await this.deps.clientProjectRepository.replay(props.key, command)

    if (replay) {
      return replay
    }

    const previous = await this.deps.clientProjectRepository.load(command)

    if (previous instanceof ApplicationError) {
      return previous
    }

    const added = ClientProjectEntity.addedReferences(previous, command)

    if (added.customerId && props.customerSource.kind === "local" && !props.isCustomerActive) {
      return new ConflictError("project_customer_inactive")
    }

    if (added.offeringId && props.offeringSource.kind === "local" && !props.isOfferingActive) {
      return new ConflictError("project_offering_inactive")
    }

    if (added.objective && !props.isObjectiveVisible) {
      return new ConflictError("project_objective_unavailable")
    }

    const line = added.allocation ? props.orderLine : null

    const entity = ClientProjectEntity.change(previous, ClientProjectChangeValue.parse(command), {
      customer: props.customerSource,
      offering: props.offeringSource,
      orderedQuantity: line?.quantity ?? null,
    })

    if (entity instanceof ApplicationError) {
      return entity
    }

    if (
      added.allocation &&
      (!line || line.customer_id !== entity.customerId || line.offering_id !== entity.offeringId)
    ) {
      return new ConflictError("order_reference_invalid")
    }

    return this.deps.clientProjectRepository.save(entity, props.key)
  }
}
