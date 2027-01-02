import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ProjectReferenceSourceValue } from "@open-base/core/delivery/project/domain/values/project-reference-source.value"
import { ClientProjectEntity } from "@open-base/core/delivery/project/domain/entities/client-project.entity"
import { ClientProjectChangeValue } from "@open-base/core/delivery/project/domain/values/client-project-change.value"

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
        member_employee_ids?: readonly string[] | null | undefined
        description: string
        status: "cancelled" | "planned" | "active" | "completed"
        starts_on: string | null
        due_on: string | null
        completed_on?: string | null | undefined
        planned_minutes: number | null
        remaining_minutes: number | null
        work_items: ReadonlyArray<{ id: string; name: string; status: "open" | "closed" }>
        id: string
        expected_revision: number
        allocation?: { order_id: string; line_number: number; quantity: number } | undefined
        offering_id?: string | null | undefined
        opportunity_id?: string | null | undefined
        objective?: { id: string; revision: number } | undefined
        reason?: string | undefined
      }
    | {
        kind: "effort"
        project_id: string
        work_item_id: string | null
        worked_on: string
        minutes: number
        status: "void" | "recorded"
        id: string
        expected_revision: number
        reason?: string | undefined
      }
  ) & {
    key: string
    /** 会社の暦日。 */
    today: string
    /** 参照を確かめた台帳。外部台帳の記録は、入口が問い合わせて有効と確かめてから渡す。 */
    customerSource: ProjectReferenceSourceValue
    offeringSource: ProjectReferenceSourceValue
    /** 新しく指す取引先が、その日に有効な顧客か。外部台帳の取引先では使わない。 */
    isCustomerActive: boolean
    /** 新しく指す商品・サービスを、その日に提供しているか。外部台帳の商品では使わない。 */
    isOfferingActive: boolean
    /** 新しく指す商談が記録されているか。 */
    isOpportunityKnown: boolean
    /** 新しく指す商談を取り消しているか。 */
    isOpportunityCancelled: boolean
    /** 新しく指す目標が有効で、記録する人に見えるか。 */
    isObjectiveVisible: boolean
    areNewMembersActive: boolean
    /** 新しく割り当てる受注の明細。確定している受注か明細が無ければ null。 */
    orderLine: { customer_id: string; offering_id: string; quantity: number } | null
  }
>

/**
 * 案件か工数の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。参照先は新しく指すときだけ
 * 確かめる。工数は案件の開いている作業の区切りにだけ付けられ、工数の付いた区切りは案件から外せない。受注の割当の合計が
 * 明細の数量を超えないことは、保存と同時に確かめる。
 */
export class RecordClientProject {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ClientProjectChangeValue(
      props.kind === "project"
        ? {
            id: props.id,
            expected_revision: props.expected_revision,
            reason: props.reason,
            kind: props.kind,
            name: props.name,
            customer_id: props.customer_id,
            allocation: props.allocation,
            offering_id: props.offering_id,
            opportunity_id: props.opportunity_id,
            objective: props.objective,
            owner_employee_id: props.owner_employee_id,
            member_employee_ids: props.member_employee_ids,
            description: props.description,
            status: props.status,
            starts_on: props.starts_on,
            due_on: props.due_on,
            completed_on: props.completed_on,
            planned_minutes: props.planned_minutes,
            remaining_minutes: props.remaining_minutes,
            work_items: props.work_items,
          }
        : {
            id: props.id,
            expected_revision: props.expected_revision,
            reason: props.reason,
            kind: props.kind,
            project_id: props.project_id,
            work_item_id: props.work_item_id,
            worked_on: props.worked_on,
            minutes: props.minutes,
            status: props.status,
          },
    )

    const replay = await this.deps.clientProjectRepository.replay(props.key, command)

    if (replay) {
      return replay
    }

    const previous = await this.deps.clientProjectRepository.load(command)

    if (previous instanceof ApplicationError) {
      return previous
    }

    const added = command.referencesAddedTo(previous?.version ?? null)

    if (!command.canSetMembers(previous?.version ?? null, this.c.var.revisions.employeeId)) {
      return new ForbiddenError("project_owner_required")
    }

    if (added.members.length > 0 && !props.areNewMembersActive) {
      return new ConflictError("project_member_unavailable")
    }

    if (added.customerId && props.customerSource.isLocal && !props.isCustomerActive) {
      return new ConflictError("project_customer_inactive")
    }

    if (added.offeringId && props.offeringSource.isLocal && !props.isOfferingActive) {
      return new ConflictError("project_offering_inactive")
    }

    if (added.opportunityId && !props.isOpportunityKnown) {
      return new ConflictError("project_opportunity_unavailable")
    }

    if (added.opportunityId && props.isOpportunityCancelled) {
      return new ConflictError("project_opportunity_cancelled")
    }

    if (command.isCompletedAfter(props.today)) {
      return new ConflictError("project_completed_in_future")
    }

    if (added.objective && !props.isObjectiveVisible) {
      return new ConflictError("project_objective_unavailable")
    }

    if (props.kind === "effort" && added.workItemId) {
      const project = await this.deps.clientProjectRepository.latest(props.project_id)

      if (project instanceof ApplicationError) {
        return project
      }

      if (!project?.version.hasOpenWorkItem(added.workItemId)) {
        return new ConflictError("project_work_item_unavailable")
      }
    }

    const removed = command.workItemsRemovedFrom(previous?.version ?? null)

    if (
      removed.length > 0 &&
      (await this.deps.clientProjectRepository.hasEffortOn(props.id, removed))
    ) {
      return new ConflictError("project_work_item_referenced")
    }

    const line = added.allocation ? props.orderLine : null

    const resolved = {
      customer: props.customerSource,
      offering: props.offeringSource,
      orderedQuantity: line?.quantity ?? null,
    }

    const project = previous
      ? previous.change(command, resolved)
      : ClientProjectEntity.open(command, resolved)

    if (project instanceof ApplicationError) {
      return project
    }

    if (
      props.kind === "project" &&
      added.allocation &&
      (line?.customer_id !== props.customer_id || line.offering_id !== props.offering_id)
    ) {
      return new ConflictError("order_reference_invalid")
    }

    return this.deps.clientProjectRepository.save(project, props.key)
  }
}
