import { z } from "zod"
import {
  decimalScale,
  objectiveIndicatorCommandSchema,
  objectiveIndicatorFieldsSchema,
  type ObjectiveIndicatorCommand,
} from "@open-base/core/goal/objective/domain/objective-command"

export const objectiveIndicatorSnapshotSchema = objectiveIndicatorFieldsSchema
  .extend({ status: z.enum(["active", "retired"]) })
  .refine((value) => decimalScale(value.target) === value.scale, "target scale")
export type ObjectiveIndicatorSnapshot = z.infer<typeof objectiveIndicatorSnapshotSchema>

export type ObjectiveIndicatorFailure =
  | "objective_indicator_revision_conflict"
  | "objective_indicator_retired"
  | "invalid_objective_indicator_transition"

/**
 * 指標の定義と目標値の版。定義、単位、測り方、桁数、目標値を改定の版で足し、前の版は変えない。測る目標は変えない。
 * 廃止した指標には版を足さず、廃止は内容を変えない。
 */
export class ObjectiveIndicatorEntity {
  private constructor(readonly snapshot: Readonly<ObjectiveIndicatorSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveIndicatorSnapshot | null,
    input: ObjectiveIndicatorCommand,
  ): ObjectiveIndicatorEntity | ObjectiveIndicatorFailure {
    const next = objectiveIndicatorCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "objective_indicator_revision_conflict"
    if (previous?.status === "retired") return "objective_indicator_retired"
    if (!previous) {
      if (next.action !== "define") return "invalid_objective_indicator_transition"
    } else {
      if (
        previous.id !== next.id ||
        previous.objective_id !== next.objective_id ||
        next.action === "define"
      )
        return "invalid_objective_indicator_transition"
      if (next.action === "retire") {
        const { action: _a, reason: _r, expected_revision: _e, ...kept } = next
        const { action: _pa, reason: _pr, expected_revision: _pe, status: _s, ...before } = previous
        if (JSON.stringify(kept) !== JSON.stringify(before))
          return "invalid_objective_indicator_transition"
      }
    }
    return new ObjectiveIndicatorEntity(
      Object.freeze({ ...next, status: next.action === "retire" ? "retired" : "active" }),
    )
  }
}
