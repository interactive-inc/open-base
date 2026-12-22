import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import type { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { ObjectiveRepository } from "@open-base/core/goal/objective/infrastructure/repositories/objective.repository"
import { objectiveFieldsRules } from "@open-base/core/goal/objective/lib/objective-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { ObjectiveEntity } from "@open-base/core/goal/objective/domain/entities/objective.entity"
import {
  ObjectiveVisibilityService,
  type ObjectiveViewer,
} from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

type Deps = Readonly<{
  units: ReadOrganizationUnits
  employees: EmployeeDirectory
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
  today: CalendarDate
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
    const command = {
      ...omitKeys(props, ["viewer", "today", "key"]),
      visibility: props.visibility ?? { organization: false, viewer_ids: [] },
    }

    const loaded = await this.deps.objectivesRepository.load(command.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["created_by", "status"])

      return sameJson(stored, command)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const viewer = props.viewer
    const objective = ObjectiveEntity.change(latest, command, { employeeId: viewer.employeeId })

    if (objective instanceof ApplicationError) {
      return objective
    }

    if (
      objective.checksOrganization &&
      !(await this.deps.units.isActiveOn(command.organization_id, props.today))
    ) {
      return new ConflictError("objective_organization_unavailable")
    }

    if (
      objective.checksOwner &&
      !(await this.deps.employees.allActiveOn([command.owner_id], props.today))
    ) {
      return new ConflictError("objective_owner_unavailable")
    }

    if (
      objective.addedViewers.length > 0 &&
      !(await this.deps.employees.allActiveOn(objective.addedViewers, props.today))
    ) {
      return new ConflictError("objective_viewer_unavailable")
    }

    const references: WriteEffect[] = []

    if (objective.checksParent && command.parent) {
      const chain = await this.deps.objectivesRepository.ancestors(command.parent.id)
      const parent = chain[0]

      if (
        !parent ||
        parent.revision !== command.parent.revision ||
        parent.snapshot.status !== "active" ||
        !objectiveVisibilityService.canViewObjective(parent.snapshot, viewer)
      ) {
        return new ConflictError("objective_parent_unavailable")
      }

      if (chain.some((step) => step.snapshot.id === command.id)) {
        return new ConflictError("objective_parent_cycle")
      }

      if (chain.length >= objectiveFieldsRules.MAX_OBJECTIVE_DEPTH) {
        return new ConflictError("objective_hierarchy_too_deep")
      }

      references.push(
        this.deps.objectivesRepository.requireVisible(command.parent, viewer),
        this.deps.objectivesRepository.requireUnchanged(
          chain.map((step) => ({ id: step.snapshot.id, revision: step.revision })),
        ),
      )
    }

    return this.deps.objectivesRepository.save(objective, props.key, references)
  }
}
