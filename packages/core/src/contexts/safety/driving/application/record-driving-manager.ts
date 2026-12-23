import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"

type Deps = Readonly<{
  managersRepository: DrivingManagerRepository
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
  /** 選任する従業員がCompanyの名簿にいるか。在籍を求めるかは入口が決め、読んで渡す。 */
  isEmployeeRegistered: boolean
  today: string
}>

/**
 * 安全運転管理者か副安全運転管理者の選任の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 最初の版で従業員が名簿にいることを確かめる。要件と台数は判定しない。
 */
export class RecordDrivingManager {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new DrivingManagerChangeValue(
      omitKeys(props, ["key", "isEmployeeRegistered", "today"]),
    )

    const loaded = await this.deps.managersRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const context = {
      today: props.today,
    }

    const manager = loaded.state
      ? loaded.state.change(command, context)
      : DrivingManagerEntity.open(command, context)

    if (manager instanceof ApplicationError) {
      return manager
    }

    if (!loaded.state && !props.isEmployeeRegistered) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.managersRepository.save(manager, props.key)
  }
}
