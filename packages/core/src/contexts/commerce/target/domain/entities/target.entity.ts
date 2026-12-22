import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import {
  type TargetCommand,
  TargetChangeValue,
} from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

export const targetRecordSchema = TargetChangeValue.fieldsSchema
  .extend({
    /** 登録した人の従業員。版を足しても変えない。 */
    created_by: z.uuid(),
    status: z.enum(["active", "cancelled"]),
  })
  .refine(TargetChangeValue.isWellFormed, "invalid target")
export type TargetRecord = z.infer<typeof targetRecordSchema>

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

type Props = Readonly<{
  id: string
  expectedRevision: number
  title: string
  scope:
    | { kind: "company" }
    | { kind: "organization"; organization_id: string }
    | { kind: "employee"; employee_id: string }
  startsOn: string
  endsOn: string
  amountYen: number
  ownerId: string
  objective: { id: string; revision: number } | null
  visibility: { viewer_ids: string[] }
  action: "cancel" | "register" | "amend"
  createdBy: string
  status: "active" | "cancelled"
  reason: string | undefined
  checksScope: boolean
  checksOwner: boolean
  addedViewers: readonly string[]
  checksObjective: boolean
}>

/**
 * 営業目標の版。登録した人と今の責任者だけが変更と取消を記録できる。対象の範囲と期間は登録した後に変えず、取り消した
 * 目標には版を足さない。取消は内容を変えない。
 */
export class TargetEntity {
  readonly id
  readonly expectedRevision
  readonly title
  readonly scope
  readonly startsOn
  readonly endsOn
  readonly amountYen
  readonly ownerId
  readonly objective
  readonly visibility
  readonly action
  readonly createdBy
  readonly status
  readonly reason
  readonly checksScope
  readonly checksOwner
  readonly addedViewers
  readonly checksObjective

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.title = props.title
    this.scope = props.scope
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.amountYen = props.amountYen
    this.ownerId = props.ownerId
    this.objective = props.objective
    this.visibility = props.visibility
    this.action = props.action
    this.createdBy = props.createdBy
    this.status = props.status
    this.reason = props.reason
    this.checksScope = props.checksScope
    this.checksOwner = props.checksOwner
    this.addedViewers = props.addedViewers
    this.checksObjective = props.checksObjective
    Object.freeze(this)
  }

  static change(
    previous: TargetRecord | null,
    input: TargetCommand,
    context: Readonly<{ employeeId: string }>,
  ): TargetEntity | ConflictError {
    const next = new TargetChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("target_revision_conflict")
    }

    if (previous && previous.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (!previous) {
      if (next.action !== "register") {
        return new ConflictError("invalid_target_transition")
      }
    } else {
      if (
        previous.id !== next.id ||
        next.action === "register" ||
        !same(previous.scope, next.scope) ||
        previous.starts_on !== next.starts_on ||
        previous.ends_on !== next.ends_on
      ) {
        return new ConflictError("invalid_target_transition")
      }

      if (!new TargetVisibilityService().canManageTarget(previous, context.employeeId)) {
        return new ConflictError("target_manager_required")
      }

      if (next.action === "cancel") {
        const kept = omitKeys(next, ["action", "reason", "expected_revision"])

        const before = omitKeys(previous, [
          "action",
          "reason",
          "expected_revision",
          "status",
          "created_by",
        ])

        if (!same(kept, before)) {
          return new ConflictError("invalid_target_transition")
        }
      }
    }

    const changing = next.action !== "cancel"
    const viewers = new Set(previous?.visibility.viewer_ids ?? [])

    const fields: Readonly<TargetRecord> = Object.freeze({
      id: next.id,
      expected_revision: next.expected_revision,
      title: next.title,
      scope: next.scope,
      starts_on: next.starts_on,
      ends_on: next.ends_on,
      amount_yen: next.amount_yen,
      owner_id: next.owner_id,
      objective: next.objective,
      visibility: next.visibility,
      action: next.action,
      reason: next.reason,
      created_by: previous?.created_by ?? context.employeeId,
      status: next.action === "cancel" ? "cancelled" : "active",
    })

    return new TargetEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      title: fields.title,
      scope: fields.scope,
      startsOn: fields.starts_on,
      endsOn: fields.ends_on,
      amountYen: fields.amount_yen,
      ownerId: fields.owner_id,
      objective: fields.objective,
      visibility: fields.visibility,
      action: fields.action,
      createdBy: fields.created_by,
      status: fields.status,
      reason: fields.reason,
      checksScope: previous === null && next.scope.kind !== "company",
      checksOwner: changing && previous?.owner_id !== next.owner_id,
      addedViewers: changing
        ? next.visibility.viewer_ids.filter((viewer) => !viewers.has(viewer))
        : [],
      checksObjective:
        changing && next.objective !== null && !same(previous?.objective ?? null, next.objective),
    })
  }
}
