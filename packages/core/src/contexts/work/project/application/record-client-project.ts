import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { IsOfferingActive } from "@open-base/core/catalog/offering/interface/queries/is-offering-active"
import type { ReadOrderAgreement } from "@open-base/core/commerce/order/interface/queries/read-order-agreement"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import type { IsObjectiveVisible } from "@open-base/core/goal/objective/interface/queries/is-objective-visible"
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
  isPartyActive: IsPartyActive
  isOfferingActive: IsOfferingActive
  isObjectiveVisible: IsObjectiveVisible
  readOrderAgreement: ReadOrderAgreement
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
    at: Date
    /** 参照を確かめた台帳。外部台帳の記録は、入口が問い合わせて有効と確かめてから渡す。 */
    customerSource: ReferenceSource
    offeringSource: ReferenceSource
    /** 目標を読む人。主務の組織は目標の閲覧の範囲を決める。 */
    objectiveViewer: ObjectiveViewer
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
      "at",
      "customerSource",
      "offeringSource",
      "objectiveViewer",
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
    const date = props.at.toISOString().slice(0, 10)

    if (
      added.customerId &&
      props.customerSource.kind === "local" &&
      !(await this.deps.isPartyActive.execute({ id: added.customerId, role: "customer", date }))
    ) {
      return new ConflictError("project_customer_inactive")
    }

    if (
      added.offeringId &&
      props.offeringSource.kind === "local" &&
      !(await this.deps.isOfferingActive.execute({ id: added.offeringId, date }))
    ) {
      return new ConflictError("project_offering_inactive")
    }

    if (
      added.objective &&
      !(await this.deps.isObjectiveVisible.execute({
        reference: added.objective,
        viewer: props.objectiveViewer,
      }))
    ) {
      return new ConflictError("project_objective_unavailable")
    }

    const order =
      added.allocation &&
      (await this.deps.readOrderAgreement.execute({ id: added.allocation.order_id }))

    const line = added.allocation && order?.agreement.lines[added.allocation.line_number - 1]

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
      (!line ||
        order?.agreement.customer_id !== entity.customerId ||
        line.offering_id !== entity.offeringId)
    ) {
      return new ConflictError("order_reference_invalid")
    }

    return this.deps.clientProjectRepository.save(entity, props.key)
  }
}
