import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { omitKeys } from "@open-base/core/lib/utils"

export type ObjectiveIndicatorSnapshot = Readonly<{
  id: string
  expected_revision: number
  objective_id: string
  name: string
  definition: string
  unit: string
  method: string
  scale: number
  target: string
  action: "define" | "revise" | "retire"
  reason?: string | undefined
  status: "active" | "retired"
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  objectiveId: string
  name: string
  definition: string
  unit: string
  method: string
  scale: number
  target: string
  action: "define" | "revise" | "retire"
  status: "active" | "retired"
  reason: string | undefined
}>

/**
 * 指標の定義と目標値の版。定義、単位、測り方、桁数、目標値を改定の版で足し、前の版は変えない。測る目標は変えない。
 * 廃止した指標には版を足さず、廃止は内容を変えない。
 */
export class ObjectiveIndicatorEntity {
  readonly id
  readonly baseRevision
  readonly objectiveId
  readonly name
  readonly definition
  readonly unit
  readonly method
  readonly scale
  readonly target
  readonly action
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.objectiveId = props.objectiveId
    this.name = props.name
    this.definition = props.definition
    this.unit = props.unit
    this.method = props.method
    this.scale = props.scale
    this.target = props.target
    this.action = props.action
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ObjectiveIndicatorSnapshot | null,
    input: ObjectiveIndicatorValue,
  ): ObjectiveIndicatorEntity | ApplicationError {
    const next = new ObjectiveIndicatorValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("objective_indicator_revision_conflict")
    }

    if (previous?.status === "retired") {
      return new ConflictError("objective_indicator_retired")
    }

    if (!previous) {
      if (next.action !== "define") {
        return new ConflictError("invalid_objective_indicator_transition")
      }
    } else {
      if (
        previous.id !== next.id ||
        previous.objective_id !== next.objective_id ||
        next.action === "define"
      ) {
        return new ConflictError("invalid_objective_indicator_transition")
      }

      if (next.action === "retire") {
        const kept = omitKeys(next, ["action", "reason", "expected_revision"])
        const before = omitKeys(previous, ["action", "reason", "expected_revision", "status"])

        if (JSON.stringify(kept) !== JSON.stringify(before)) {
          return new ConflictError("invalid_objective_indicator_transition")
        }
      }
    }

    return new ObjectiveIndicatorEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      objectiveId: next.objective_id,
      name: next.name,
      definition: next.definition,
      unit: next.unit,
      method: next.method,
      scale: next.scale,
      target: next.target,
      action: next.action,
      status: next.action === "retire" ? "retired" : "active",
      reason: next.reason,
    })
  }
}
