import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { WhistleblowingEmployeeAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-employee.adapter"
import type { WhistleblowingDesignationRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { WhistleblowingDesignationEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { WhistleblowingDesignationValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-designation.value"

type Deps = Readonly<{
  designationsRepository: WhistleblowingDesignationRepository
  employeeAdapter: WhistleblowingEmployeeAdapter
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
  today: string
  /** 要求した人の従業員。受諾は指定された本人に限る。 */
  actorEmployeeId: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
}>

/**
 * 担当者の指定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ従業員に終わって
 * いない指定は一つだけ。指定と解除は、案を書いた版をその版を記録した人が申請し、本人とも代理とも異なる人が承認した
 * ことを確かめる。案と指定と受諾では、指定する従業員の在籍を確かめる。
 */
export class RecordWhistleblowingDesignation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new WhistleblowingDesignationValue(
      omitKeys(props, [
        "key",
        "today",
        "actorEmployeeId",
        "decidedByHuman",
        "procedure",
        "submission",
      ]),
    )

    const loaded = await this.deps.designationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    if (!loaded.state && (await this.deps.designationsRepository.hasOpenFor(props.employee_id))) {
      return new ConflictError("whistleblowing_designation_open")
    }

    const applicationNumber =
      props.change.type === "designated" || props.change.type === "released"
        ? props.change.application_number
        : null

    const approval =
      loaded.state && applicationNumber !== null
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.state.actorAccountId,
            submittedAt: loaded.state.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("whistleblowing_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("whistleblowing_approval_invalid", undefined, {
        cause: approval,
      })
    }

    const context = {
      today: props.today,
      actorEmployeeId: props.actorEmployeeId,
      decidedByHuman: props.decidedByHuman,
      approval,
    }

    const designation = loaded.state
      ? loaded.state.designation.revise(command, context)
      : WhistleblowingDesignationEntity.open(command, context)

    if (designation instanceof ApplicationError) {
      return designation
    }

    if (["proposed", "designated", "acknowledged"].includes(props.change.type)) {
      const employee = await this.deps.employeeAdapter.requireEmployee(
        props.employee_id,
        props.today,
      )

      if (employee instanceof ApplicationError) {
        return employee
      }
    }

    return this.deps.designationsRepository.save(designation, props.key)
  }
}
