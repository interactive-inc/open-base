import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/values/objective-viewer.value"

type Deps = Readonly<{
  objectivesRepository: ObjectiveRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  level: "company" | "organization"
  title: string
  description: string
  organization_id: string
  owner_id: string
  starts_on: string
  ends_on: string
  parent: { id: string; revision: number } | null
  action: "register" | "cancel" | "amend" | "close"
  visibility?: { organization: boolean; viewer_ids: string[] } | undefined
  reason?: string | undefined

  viewer: ObjectiveViewer
  /** 担当の組織が今日あるか。 */
  isOrganizationActive: boolean
  /** 責任者と閲覧者のうち、今日在籍している従業員。 */
  activeEmployeeIds: ReadonlySet<string>
  key: string
}>

/**
 * 目標の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。担当の組織、責任者、新しく加えた
 * 閲覧者は今日の Company で確かめる。上位の目標は閲覧できて有効な最新の版に限り、たどった版が保存まで変わらないことを
 * 同じバッチで確かめる。
 */
export class RecordObjective {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ObjectiveChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      level: props.level,
      title: props.title,
      description: props.description,
      organization_id: props.organization_id,
      owner_id: props.owner_id,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      parent: props.parent,
      visibility: props.visibility ?? { organization: false, viewer_ids: [] },
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.objectivesRepository.load(command.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const context = { employeeId: props.viewer.employeeId }

    const objective = loaded.latest
      ? loaded.latest.change(command, context)
      : ObjectiveEntity.open(command, context)

    if (objective instanceof ApplicationError) {
      return objective
    }

    const previous = loaded.latest?.version ?? null

    if (command.changesOrganization(previous) && !props.isOrganizationActive) {
      return new ConflictError("objective_organization_unavailable")
    }

    if (command.changesOwner(previous) && !props.activeEmployeeIds.has(command.owner_id)) {
      return new ConflictError("objective_owner_unavailable")
    }

    if (command.addedViewers(previous).some((id) => !props.activeEmployeeIds.has(id))) {
      return new ConflictError("objective_viewer_unavailable")
    }

    if (!command.parent || !command.changesParent(previous)) {
      return this.deps.objectivesRepository.save(objective, props.key, [])
    }

    const ancestors = await this.deps.objectivesRepository.ancestors(command.parent.id)
    const failure = objective.parentFailure(ancestors, props.viewer)

    if (failure) {
      return failure
    }

    return this.deps.objectivesRepository.save(objective, props.key, ancestors)
  }
}
