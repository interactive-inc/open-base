import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"

type Deps = Readonly<{
  committeesRepository: CommitteeRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "safety" | "health" | "safety_and_health"
  name: string
  workplace: string
  members: {
    employee_id: string
    seat:
      | "other"
      | "chair"
      | "safety_manager"
      | "health_supervisor"
      | "occupational_physician"
      | "safety_experienced"
      | "health_experienced"
      | "measurement_expert"
    recommended: boolean
  }[]
  status: "active" | "dissolved"
  reason: string | null
  key: string
  /** 委員の従業員が、すべて今日在籍しているか。入口が読んで渡す。 */
  areEmployeesActive: boolean
}>

/**
 * 委員会の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。委員の在籍は解散の版を除いて
 * 確かめる。
 */
export class RecordCommittee {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CommitteeChangeValue(omitKeys(props, ["key", "areEmployeesActive"]))
    const loaded = await this.deps.committeesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const committee = loaded.state ? loaded.state.change(command) : CommitteeEntity.open(command)

    if (committee instanceof ApplicationError) {
      return committee
    }

    if (committee.status === "active" && !props.areEmployeesActive) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.committeesRepository.save(committee, props.key)
  }
}
