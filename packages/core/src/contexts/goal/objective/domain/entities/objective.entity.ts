import { z } from "zod"
import {
  isWellFormedObjective,
  objectiveCommandSchema,
  objectiveFieldsSchema,
  type ObjectiveCommand,
} from "@open-base/core/goal/objective/domain/objective-command"
import { canManageObjective } from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"

export const objectiveSnapshotSchema = objectiveFieldsSchema
  .extend({
    /** 登録した人の従業員。版を足しても変えない。 */
    created_by: z.uuid(),
    status: z.enum(["active", "closed", "cancelled"]),
  })
  .refine(isWellFormedObjective, "invalid objective")
export type ObjectiveSnapshot = z.infer<typeof objectiveSnapshotSchema>

export type ObjectiveFailure =
  | "objective_revision_conflict"
  | "objective_finalized"
  | "invalid_objective_transition"
  | "objective_manager_required"

export type ObjectiveChangeContext = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
}>

const sameReference = (left: ObjectiveCommand["parent"], right: ObjectiveCommand["parent"]) =>
  JSON.stringify(left) === JSON.stringify(right)

/**
 * 会社と組織の目標の版。登録した人と今の責任者だけが変更、閉じる、取り消すを記録できる。閉じた目標と取り消した目標には
 * 版を足さない。閉じると取り消すは内容を変えない。
 */
export class ObjectiveEntity {
  private constructor(
    readonly snapshot: Readonly<ObjectiveSnapshot>,
    /** 担当の組織が今日あるかを確かめるか。 */
    readonly checksOrganization: boolean,
    /** 責任者が今日在籍しているかを確かめるか。 */
    readonly checksOwner: boolean,
    /** 新しく加えた閲覧者。今日在籍しているかを確かめる。 */
    readonly addedViewers: readonly string[],
    /** 新しく指定した上位の目標を、保存と同じバッチで確かめるか。 */
    readonly checksParent: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveSnapshot | null,
    input: ObjectiveCommand,
    context: ObjectiveChangeContext,
  ): ObjectiveEntity | ObjectiveFailure {
    const next = objectiveCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "objective_revision_conflict"
    if (previous && previous.status !== "active") return "objective_finalized"
    if (!previous) {
      if (next.action !== "register") return "invalid_objective_transition"
    } else {
      if (previous.id !== next.id || next.action === "register" || previous.level !== next.level)
        return "invalid_objective_transition"
      if (!canManageObjective(previous, context.employeeId)) return "objective_manager_required"
      if (next.action === "close" || next.action === "cancel") {
        const { action: _a, reason: _r, expected_revision: _e, ...kept } = next
        const {
          action: _pa,
          reason: _pr,
          expected_revision: _pe,
          status: _s,
          created_by: _c,
          ...before
        } = previous
        if (JSON.stringify(kept) !== JSON.stringify(before)) return "invalid_objective_transition"
      }
    }
    const changing = next.action === "register" || next.action === "amend"
    const before = new Set(previous?.visibility.viewer_ids ?? [])
    return new ObjectiveEntity(
      Object.freeze({
        ...next,
        created_by: previous?.created_by ?? context.employeeId,
        status:
          next.action === "close" ? "closed" : next.action === "cancel" ? "cancelled" : "active",
      }),
      changing && previous?.organization_id !== next.organization_id,
      changing && previous?.owner_id !== next.owner_id,
      changing ? next.visibility.viewer_ids.filter((id) => !before.has(id)) : [],
      changing &&
        next.parent !== null &&
        (!previous || !sameReference(previous.parent, next.parent)),
    )
  }
}
