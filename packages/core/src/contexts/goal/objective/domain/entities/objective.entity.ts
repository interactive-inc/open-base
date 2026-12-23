import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ObjectiveChangeValue } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import { ObjectiveVisibilityService } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

const objectiveVisibilityService = new ObjectiveVisibilityService()

export type ObjectiveSnapshot = Readonly<{
  id: string
  expected_revision: number
  level: "organization" | "company"
  title: string
  description: string
  organization_id: string
  owner_id: string
  starts_on: string
  ends_on: string
  parent: { id: string; revision: number } | null
  visibility: { organization: boolean; viewer_ids: string[] }
  action: "register" | "amend" | "close" | "cancel"
  reason?: string | undefined
  created_by: string
  status: "active" | "closed" | "cancelled"
}>

type ObjectiveChangeContext = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
}>

const sameReference = (
  left: ObjectiveChangeValue["parent"],
  right: ObjectiveChangeValue["parent"],
) => JSON.stringify(left) === JSON.stringify(right)

type Props = Readonly<{
  id: string
  baseRevision: number
  level: "organization" | "company"
  title: string
  description: string
  organizationId: string
  ownerId: string
  startsOn: string
  endsOn: string
  parent: { id: string; revision: number } | null
  visibility: { organization: boolean; viewer_ids: string[] }
  action: "register" | "amend" | "close" | "cancel"
  createdBy: string
  status: "cancelled" | "active" | "closed"
  reason: string | undefined
  checksOrganization: boolean
  checksOwner: boolean
  addedViewers: readonly string[]
  checksParent: boolean
}>

/**
 * 会社と組織の目標の版。登録した人と今の責任者だけが変更、閉じる、取り消すを記録できる。閉じた目標と取り消した目標には
 * 版を足さない。閉じると取り消すは内容を変えない。
 */
export class ObjectiveEntity {
  readonly id
  readonly baseRevision
  readonly level
  readonly title
  readonly description
  readonly organizationId
  readonly ownerId
  readonly startsOn
  readonly endsOn
  readonly parent
  readonly visibility
  readonly action
  readonly createdBy
  readonly status
  readonly reason
  readonly checksOrganization
  readonly checksOwner
  readonly addedViewers
  readonly checksParent

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.level = props.level
    this.title = props.title
    this.description = props.description
    this.organizationId = props.organizationId
    this.ownerId = props.ownerId
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.parent = props.parent
    this.visibility = props.visibility
    this.action = props.action
    this.createdBy = props.createdBy
    this.status = props.status
    this.reason = props.reason
    this.checksOrganization = props.checksOrganization
    this.checksOwner = props.checksOwner
    this.addedViewers = props.addedViewers
    this.checksParent = props.checksParent
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveSnapshot | null,
    input: ObjectiveChangeValue,
    context: ObjectiveChangeContext,
  ): ObjectiveEntity | ApplicationError {
    const next = new ObjectiveChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("objective_revision_conflict")
    }

    if (previous && previous.status !== "active") {
      return new ConflictError("objective_finalized")
    }

    if (!previous) {
      if (next.action !== "register") {
        return new ConflictError("invalid_objective_transition")
      }
    } else {
      if (previous.id !== next.id || next.action === "register" || previous.level !== next.level) {
        return new ConflictError("invalid_objective_transition")
      }

      if (!objectiveVisibilityService.canManageObjective(previous, context.employeeId)) {
        return new ConflictError("objective_manager_required")
      }

      if (next.action === "close" || next.action === "cancel") {
        const kept = omitKeys(next, ["action", "reason", "expected_revision"])

        const before = omitKeys(previous, [
          "action",
          "reason",
          "expected_revision",
          "status",
          "created_by",
        ])

        if (JSON.stringify(kept) !== JSON.stringify(before)) {
          return new ConflictError("invalid_objective_transition")
        }
      }
    }

    const changing = next.action === "register" || next.action === "amend"
    const before = new Set(previous?.visibility.viewer_ids ?? [])

    return new ObjectiveEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      level: next.level,
      title: next.title,
      description: next.description,
      organizationId: next.organization_id,
      ownerId: next.owner_id,
      startsOn: next.starts_on,
      endsOn: next.ends_on,
      parent: next.parent,
      visibility: next.visibility,
      action: next.action,
      createdBy: previous?.created_by ?? context.employeeId,
      status:
        next.action === "close" ? "closed" : next.action === "cancel" ? "cancelled" : "active",
      reason: next.reason,
      checksOrganization: changing && previous?.organization_id !== next.organization_id,
      checksOwner: changing && previous?.owner_id !== next.owner_id,
      addedViewers: changing ? next.visibility.viewer_ids.filter((id) => !before.has(id)) : [],
      checksParent:
        changing &&
        next.parent !== null &&
        (!previous || !sameReference(previous.parent, next.parent)),
    })
  }
}
