import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { WhistleblowingEmployeeAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-employee.adapter"
import type { WhistleblowingDesignationRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"

type Deps = Readonly<{
  today: string
  /** 要求した人の従業員。受諾は指定された本人に限る。 */
  actorEmployeeId: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /**
   * 指定する従業員が今日在籍しアカウントと結び付いていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  employeeAdapter: WhistleblowingEmployeeAdapter
  /** 申請番号の承認を、案を書いた版を記録した人とその時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
  designationsRepository: WhistleblowingDesignationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  kinds: (
    | "other"
    | "public_interest"
    | "power_harassment"
    | "sexual_harassment"
    | "maternity_harassment"
    | "customer_harassment"
  )[]
  status: "designated" | "proposed" | "withdrawn" | "released" | "release_proposed"
  acknowledged_on: string | null
  change:
    | { type: "proposed" }
    | { type: "withdrawn" }
    | { type: "designated"; application_number: number }
    | { type: "acknowledged" }
    | { type: "release_proposed" }
    | { type: "release_withdrawn" }
    | { type: "released"; application_number: number }
  reason: string
  key: string
}>

/**
 * 担当者の指定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ従業員に終わって
 * いない指定は一つだけ。指定と解除は、案を書いた版をその版を記録した人が申請し、本人とも代理とも異なる人が承認した
 * ことを合成側で確かめ、同じバッチで照合する。案と指定と受諾では、指定する従業員の在籍を確かめる。
 */
export class RecordWhistleblowingDesignation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.designationsRepository.load(props.id, props.key)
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

    if (!state && (await this.deps.designationsRepository.hasOpenFor(props.employee_id))) {
      return new ConflictError("whistleblowing_designation_open")
    }

    const change = props.change

    const applicationNumber =
      change.type === "designated" || change.type === "released" ? change.application_number : null

    const authorization =
      state && applicationNumber !== null
        ? await this.deps.authorize(applicationNumber, state.actorAccountId, state.recordedAt)
        : null

    const designation = WhistleblowingDesignationEntity.change(state, omitKeys(props, ["key"]), {
      today: this.deps.today,
      actorEmployeeId: this.deps.actorEmployeeId,
      decidedByHuman: this.deps.decidedByHuman,
      approval: authorization?.approval ?? null,
    })

    if (designation instanceof ApplicationError) {
      return designation
    }

    const references: WriteEffect[] = []

    if (state) {
      references.push(this.deps.designationsRepository.requireRevision(props.id, state.revision))
    }

    if (authorization) {
      references.push(authorization.guard)
    }

    if (["proposed", "designated", "acknowledged"].includes(change.type)) {
      const employee = await this.deps.employeeAdapter.requireEmployee(
        props.employee_id,
        this.deps.today,
      )

      if (employee instanceof ApplicationError) {
        return employee
      }

      references.push(...employee)
    }

    return this.deps.designationsRepository.save(designation, props.key, references)
  }
}
