import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { HealthDesignationRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-designation.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { HealthDesignationValue } from "@open-base/core/safety/health/domain/values/health-designation.value"

type Deps = Readonly<{
  designationsRepository: HealthDesignationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  employee_id: string
  role: "health_supervisor" | "occupational_physician" | "personnel_staff" | "other_staff"
  scopes: ("checkup" | "interview" | "stress_check")[]
  status: "designated" | "proposed" | "withdrawn" | "released"
  acknowledged_on: string | null
  change:
    | { type: "proposed" }
    | { type: "withdrawn" }
    | { type: "designated"; application_number: number }
    | { type: "acknowledged" }
    | { type: "released" }
  reason: string
  key: string
  today: string
  /** 要求した人の従業員。受諾は指定された本人に限る。 */
  actorEmployeeId: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 指定する従業員が今日在籍し、アカウントと結び付いているか。入口が読んで渡す。 */
  isEmployeeActiveWithAccount: boolean
  /** 承認の案件を読むアカウント。 */
  /** 指定を承認する手続き（`<key>@<revision>`）。 */
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
}>

/**
 * 健康の情報の担当者の指定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ従業員に
 * 終わっていない指定は一つだけ。指定は、案を書いた版をその版を記録した人が申請し、本人とも代理とも異なる人が承認した
 * ことを確かめる。承認した案件は取り消せないので、保存の時には確かめ直さない。案と指定と受諾では、指定する従業員の
 * 在籍を確かめる。
 */
export class RecordHealthDesignation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new HealthDesignationValue(
      omitKeys(props, [
        "key",
        "today",
        "actorEmployeeId",
        "decidedByHuman",
        "isEmployeeActiveWithAccount",
        "submission",
        "procedure",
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
      return new ConflictError("health_designation_open")
    }

    let approval = null

    if (loaded.state && props.change.type === "designated" && props.decidedByHuman) {
      approval = ApprovedSubmission.verify({
        submission: props.submission,
        author: loaded.state.actorAccountId,
        submittedAt: loaded.state.recordedAt,
        procedure: props.procedure,
      })

      if (approval instanceof UnavailableError) {
        return new UnavailableError("health_designation_approval_unavailable", undefined, {
          cause: approval,
        })
      }

      if (approval instanceof ApplicationError) {
        return new ConflictError("health_designation_approval_invalid", undefined, {
          cause: approval,
        })
      }
    }

    const context = {
      today: props.today,
      actorEmployeeId: props.actorEmployeeId,
      decidedByHuman: props.decidedByHuman,
      approval,
    }

    const designation = loaded.state
      ? loaded.state.designation.revise(command, context)
      : HealthDesignationEntity.open(command, context)

    if (designation instanceof ApplicationError) {
      return designation
    }

    if (
      ["proposed", "designated", "acknowledged"].includes(props.change.type) &&
      !props.isEmployeeActiveWithAccount
    ) {
      return new NotFoundError("employee_not_found")
    }

    return this.deps.designationsRepository.save(designation, props.key)
  }
}
