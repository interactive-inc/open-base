import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"

type Deps = Readonly<{
  managersRepository: DrivingManagerRepository

  /** 合成側がCompanyの名簿と社用車の台帳の公開操作から用意する。 */

  today: string
  /**
   * 従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。在籍を求めるかは合成側が
   * 決める。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly WriteEffect[] | NotFoundError>
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  role: "manager" | "deputy"
  employee_id: string
  home_base: string
  starts_on: string
  ends_on: string | null
  appointment_notice: { notified_on: string; reference: string } | null
  dismissal_notice: { notified_on: string; reference: string } | null
  status: "designated" | "voided"
  reason: string | null
  key: string
}>

/**
 * 安全運転管理者か副安全運転管理者の選任の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 最初の版で従業員を確かめ、読んだ版が保存の時にも最新であることを同じバッチで確かめる。要件と台数は判定しない。
 */
export class RecordDrivingManager {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.managersRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if ((state?.revision ?? 0) !== props.expected_revision)
      return new ConflictError("catalog_write_conflict")
    const manager = DrivingManagerEntity.change(state?.manager ?? null, omitKeys(props, ["key"]), {
      today: this.deps.today,
    })
    if (manager instanceof ApplicationError) return manager
    const references: WriteEffect[] = []
    if (state)
      references.push(this.deps.managersRepository.requireRevision(props.id, state.revision))
    else {
      const employees = await this.deps.checkEmployees([props.employee_id])
      if (employees instanceof ApplicationError) return employees
      references.push(...employees)
    }
    return this.deps.managersRepository.save(manager, props.key, references)
  }
}
