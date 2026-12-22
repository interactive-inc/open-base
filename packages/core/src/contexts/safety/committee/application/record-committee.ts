import { ApplicationError, ConflictError, type NotFoundError } from "@open-base/core/lib/errors"
import type { CommitteeRepository } from "@open-base/core/safety/committee/infrastructure/repositories/committee.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"

type Deps = Readonly<{
  committeesRepository: CommitteeRepository

  /** 合成側がCompanyの名簿から用意する。 */

  /**
   * 委員の従業員が今日在籍していることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  checkEmployees: (
    employeeIds: readonly string[],
  ) => Promise<readonly WriteEffect[] | NotFoundError>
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
}>

/**
 * 委員会の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。委員の在籍は解散の版を除いて
 * 確かめ、読んだ版が保存の時にも最新であることを同じバッチで確かめる。
 */
export class RecordCommittee {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.committeesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const state = loaded.state

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const committee = CommitteeEntity.change(state?.committee ?? null, omitKeys(props, ["key"]))

    if (committee instanceof ApplicationError) {
      return committee
    }

    const references: WriteEffect[] = []

    if (state) {
      references.push(this.deps.committeesRepository.requireRevision(props.id, state.revision))
    }

    if (props.status === "active") {
      const employees = await this.deps.checkEmployees(
        props.members.map((member) => member.employee_id),
      )

      if (employees instanceof ApplicationError) {
        return employees
      }

      references.push(...employees)
    }

    return this.deps.committeesRepository.save(committee, props.key, references)
  }
}
