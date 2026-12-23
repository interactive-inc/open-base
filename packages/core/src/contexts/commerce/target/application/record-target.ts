import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

type Deps = Readonly<{
  targetRepository: TargetRepository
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
  /** 対象の組織が今日あるか。 */
  isOrganizationActive: boolean
  /** 対象の担当者、責任者、閲覧者のうち、今日在籍している従業員。 */
  activeEmployeeIds: ReadonlySet<string>
  /** 結び付ける会社目標が有効で、記録する人が閲覧できるか。会社目標が無いか、取消なら使わない。 */
  isObjectiveVisible: boolean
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
    const command = new TargetChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      title: props.title,
      scope: props.scope,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      amount_yen: props.amount_yen,
      owner_id: props.owner_id,
      objective: props.objective ?? null,
      visibility: props.visibility ?? { viewer_ids: [] },
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.targetRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const target = loaded.latest
      ? loaded.latest.change(command, props.employeeId)
      : TargetEntity.open(command, props.employeeId)

    if (target instanceof ApplicationError) {
      return target
    }

    if (target.checksScope) {
      if (props.scope.kind === "organization" && !props.isOrganizationActive) {
        return new ConflictError("target_organization_unavailable")
      }

      if (
        props.scope.kind === "employee" &&
        !props.activeEmployeeIds.has(props.scope.employee_id)
      ) {
        return new ConflictError("target_employee_unavailable")
      }
    }

    if (target.changesOwner(loaded.latest) && !props.activeEmployeeIds.has(command.owner_id)) {
      return new ConflictError("target_owner_unavailable")
    }

    if (!target.addedViewers(loaded.latest).every((id) => props.activeEmployeeIds.has(id))) {
      return new ConflictError("target_viewer_unavailable")
    }

    if (target.changesObjective(loaded.latest) && !props.isObjectiveVisible) {
      return new ConflictError("target_objective_unavailable")
    }

    return this.deps.targetRepository.save(target, props.key)
  }
}
