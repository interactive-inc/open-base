import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"

type Deps = Readonly<{
  targetRepository: TargetRepository
}> &
  TargetChecks<WriteEffect>

/** 合成側が Company と会社目標の公開操作から用意する。 */
export type TargetChecks<Effect extends object> = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 組織の単位が今日あるか。 */
  isActiveOrganization: (organizationUnitId: string) => Promise<boolean>
  /** 指定の従業員が全員、今日在籍しているか。 */
  areActiveEmployees: (employeeIds: readonly string[]) => Promise<boolean>
  /** 結び付ける会社目標が閲覧できて有効な最新の版であることを、保存と同じバッチで確かめる文。 */
  requireObjective: (reference: Readonly<{ id: string; revision: number }>) => Promise<Effect>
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
}>

/**
 * 営業目標の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。対象の組織か担当者、責任者、
 * 新しく加えた閲覧者は今日の Company で確かめ、新しく結び付けた会社目標は目標の公開操作で保存と同じバッチで確かめる。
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
      ...omitKeys(props, ["key"]),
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

    const target = TargetEntity.change(latest, command, {
      employeeId: this.deps.employeeId,
    })

    if (target instanceof ApplicationError) {
      return target
    }

    if (target.checksScope) {
      const scope = command.scope

      if (
        scope.kind === "organization" &&
        !(await this.deps.isActiveOrganization(scope.organization_id))
      ) {
        return new ConflictError("target_organization_unavailable")
      }

      if (scope.kind === "employee" && !(await this.deps.areActiveEmployees([scope.employee_id]))) {
        return new ConflictError("target_employee_unavailable")
      }
    }

    if (target.checksOwner && !(await this.deps.areActiveEmployees([command.owner_id]))) {
      return new ConflictError("target_owner_unavailable")
    }

    if (
      target.addedViewers.length > 0 &&
      !(await this.deps.areActiveEmployees(target.addedViewers))
    ) {
      return new ConflictError("target_viewer_unavailable")
    }

    const references: WriteEffect[] = []

    if (target.checksObjective && command.objective) {
      references.push(await this.deps.requireObjective(command.objective))
    }

    return this.deps.targetRepository.save(target, props.key, references)
  }
}
