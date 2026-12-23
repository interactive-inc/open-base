import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsObjectiveVisible } from "@open-base/core/goal/objective/interface/queries/is-objective-visible"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

type Deps = Readonly<{
  targetRepository: TargetRepository
  isObjectiveVisible: IsObjectiveVisible
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  scope:
    | { kind: "company" }
    | { kind: "organization"; organization_id: string }
    | { kind: "employee"; employee_id: string }
  starts_on: string
  ends_on: string
  amount_yen: number
  owner_id: string
  action: "register" | "cancel" | "amend"
  objective?: { id: string; revision: number } | null | undefined
  visibility?: { viewer_ids: string[] } | undefined
  reason?: string | undefined
  key: string
  /** 記録する人の従業員。 */
  employeeId: string
  /** 記録する人の今日の主務の組織。 */
  organizationUnitId: string | null
  /** 対象の組織が今日あるか。 */
  isOrganizationActive: boolean
  /** 対象の担当者、責任者、閲覧者のうち、今日在籍している従業員。 */
  activeEmployeeIds: ReadonlySet<string>
}>

/**
 * 営業目標の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。対象の組織か担当者、責任者、
 * 新しく加えた閲覧者は今日の Company で確かめ、新しく結び付けた会社目標は閲覧できて有効なことを確かめる。
 */
export class RecordTarget {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = {
      ...omitKeys(props, [
        "key",
        "employeeId",
        "organizationUnitId",
        "isOrganizationActive",
        "activeEmployeeIds",
      ]),
      objective: props.objective ?? null,
      visibility: props.visibility ?? { viewer_ids: [] },
    }

    const loaded = await this.deps.targetRepository.load(command.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.record, ["created_by", "status"])

      return sameJson(stored, command)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const target = TargetEntity.change(latest, new TargetChangeValue(command), {
      employeeId: props.employeeId,
    })

    if (target instanceof ApplicationError) {
      return target
    }

    if (target.checksScope) {
      const scope = command.scope

      if (scope.kind === "organization" && !props.isOrganizationActive) {
        return new ConflictError("target_organization_unavailable")
      }

      if (scope.kind === "employee" && !props.activeEmployeeIds.has(scope.employee_id)) {
        return new ConflictError("target_employee_unavailable")
      }
    }

    if (target.checksOwner && !props.activeEmployeeIds.has(command.owner_id)) {
      return new ConflictError("target_owner_unavailable")
    }

    if (!target.addedViewers.every((id) => props.activeEmployeeIds.has(id))) {
      return new ConflictError("target_viewer_unavailable")
    }

    if (
      target.checksObjective &&
      command.objective &&
      !(await this.deps.isObjectiveVisible.execute({
        reference: command.objective,
        viewer: { employeeId: props.employeeId, organizationUnitId: props.organizationUnitId },
      }))
    ) {
      return new ConflictError("target_objective_unavailable")
    }

    return this.deps.targetRepository.save(target, props.key)
  }
}
