import { z } from "zod"
import {
  isWellFormedTarget,
  targetCommandSchema,
  targetFieldsSchema,
  type TargetCommand,
} from "@open-base/core/commerce/target/domain/target-command"
import { canManageTarget } from "@open-base/core/commerce/target/domain/policies/target-visibility.policy"

export const targetRecordSchema = targetFieldsSchema
  .extend({
    /** 登録した人の従業員。版を足しても変えない。 */
    created_by: z.uuid(),
    status: z.enum(["active", "cancelled"]),
  })
  .refine(isWellFormedTarget, "invalid target")
export type TargetRecord = z.infer<typeof targetRecordSchema>

export type TargetFailure =
  | "target_revision_conflict"
  | "target_cancelled"
  | "invalid_target_transition"
  | "target_manager_required"

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

/**
 * 営業目標の版。登録した人と今の責任者だけが変更と取消を記録できる。対象の範囲と期間は登録した後に変えず、取り消した
 * 目標には版を足さない。取消は内容を変えない。
 */
export class TargetEntity {
  private constructor(
    readonly record: Readonly<TargetRecord>,
    /** 対象の組織か担当者が今日あるかを確かめるか。登録のときだけ。 */
    readonly checksScope: boolean,
    /** 責任者が今日在籍しているかを確かめるか。 */
    readonly checksOwner: boolean,
    /** 新しく加えた閲覧者。今日在籍しているかを確かめる。 */
    readonly addedViewers: readonly string[],
    /** 新しく結び付けた会社目標を、保存と同じバッチで確かめるか。 */
    readonly checksObjective: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: TargetRecord | null,
    input: TargetCommand,
    context: Readonly<{ employeeId: string }>,
  ): TargetEntity | TargetFailure {
    const next = targetCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "target_revision_conflict"
    if (previous && previous.status !== "active") return "target_cancelled"
    if (!previous) {
      if (next.action !== "register") return "invalid_target_transition"
    } else {
      if (
        previous.id !== next.id ||
        next.action === "register" ||
        !same(previous.scope, next.scope) ||
        previous.starts_on !== next.starts_on ||
        previous.ends_on !== next.ends_on
      )
        return "invalid_target_transition"
      if (!canManageTarget(previous, context.employeeId)) return "target_manager_required"
      if (next.action === "cancel") {
        const { action: _a, reason: _r, expected_revision: _e, ...kept } = next
        const {
          action: _pa,
          reason: _pr,
          expected_revision: _pe,
          status: _s,
          created_by: _c,
          ...before
        } = previous
        if (!same(kept, before)) return "invalid_target_transition"
      }
    }
    const changing = next.action !== "cancel"
    const viewers = new Set(previous?.visibility.viewer_ids ?? [])
    return new TargetEntity(
      Object.freeze({
        ...next,
        created_by: previous?.created_by ?? context.employeeId,
        status: next.action === "cancel" ? "cancelled" : "active",
      }),
      previous === null && next.scope.kind !== "company",
      changing && previous?.owner_id !== next.owner_id,
      changing ? next.visibility.viewer_ids.filter((viewer) => !viewers.has(viewer)) : [],
      changing && next.objective !== null && !same(previous?.objective ?? null, next.objective),
    )
  }
}
