import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import { HealthRecordTypeValue } from "@open-base/core/safety/health/domain/values/health-record-type.value"
import { HealthRecordValue } from "@open-base/core/safety/health/domain/values/health-record.value"

type Deps = Readonly<{
  contents: JsonSealer
  recordsRepository: HealthRecordRepository
}>

type Props = Readonly<
  (
    | {
        conducted_from: string
        conducted_to: string
        implementer: "physician" | "public_health_nurse" | "trained_professional"
        group_analysis: { attachment_id: string; sha256: string } | null
        authority_report: { submitted_on: string; reference: string } | null
        id: string
        expected_revision: number
        recorded_on: string
        status: "voided" | "recorded"
        reason: string | null
        type: "stress_check_round"
      }
    | {
        employee_id: string
        kind:
          | "hiring"
          | "periodic"
          | "specific_work"
          | "special"
          | "dental"
          | "instructed"
          | "submitted"
          | "self_initiated"
        examined_on: string
        submitted_on: string | null
        result_notified_on?: string
        result: { attachment_id: string; sha256: string }
        abnormal_finding: boolean
        opinion: {
          heard_on: string
          given_by: "occupational_physician" | "physician" | "dentist"
          category: "normal" | "restricted" | "leave"
          document: { attachment_id: string; sha256: string } | null
        } | null
        measure: {
          decided_on: string
          measures: (
            | "other"
            | "workplace_change"
            | "task_change"
            | "hours_reduction"
            | "night_work_reduction"
          )[]
          reported_to_committee: boolean
        } | null
        id: string
        expected_revision: number
        recorded_on: string
        status: "voided" | "recorded"
        reason: string | null
        type: "checkup"
      }
    | {
        employee_id: string
        basis: "long_hours" | "research_development" | "high_professional" | "stress"
        requested_on: string | null
        working_time_notified_on?: string
        conducted_on: string
        working_time: {
          period_from: string
          period_to: string
          record_ids: string[]
          record_revisions?: number[]
        } | null
        result: { attachment_id: string; sha256: string }
        opinion: {
          heard_on: string
          given_by: "occupational_physician" | "physician" | "dentist"
          category: "normal" | "restricted" | "leave"
          document: { attachment_id: string; sha256: string } | null
        } | null
        measure: {
          decided_on: string
          measures: (
            | "other"
            | "workplace_change"
            | "task_change"
            | "hours_reduction"
            | "night_work_reduction"
          )[]
          reported_to_committee: boolean
        } | null
        id: string
        expected_revision: number
        recorded_on: string
        status: "voided" | "recorded"
        reason: string | null
        type: "interview"
      }
    | {
        round_id: string
        employee_id: string
        consent: {
          obtained_on: string
          method: "electronic" | "written"
          evidence: { attachment_id: string; sha256: string }
        }
        received_on: string
        stress_timeline?: Readonly<{
          conducted_at: string
          result_notified_at: string
          obtained_at: string
          received_at: string
        }>
        result: { attachment_id: string; sha256: string }
        id: string
        expected_revision: number
        recorded_on: string
        status: "voided" | "recorded"
        reason: string | null
        type: "stress_check_result"
      }
  ) & {
    key: string
    today: string
    /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
    decidedByHuman: boolean
    /** 担当者の判定（`resolveHealthHandler`）が返した受け持つ範囲。 */
    scopes: ReadonlySet<HealthRecordEntity["scope"]>
    /** 記録の従業員がCompanyの名簿にいるか。退職した人の記録も残すので、在籍は求めない。従業員を持たない実施の記録では見ない。 */
    isEmployeeRegistered: boolean
    /** 労働時間の状況として参照する勤務の記録が、すべてその従業員のものか。参照の無い記録では見ない。時間は受け取らない。 */
    areWorkingTimeRecordsOwned: boolean
    workingTimeGuard?: Parameters<HealthRecordRepository["save"]>[3]
  }
>

/**
 * 担当者が健康の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。受け持たない範囲の
 * 記録と無い記録は同じく見つからないとする。ストレスチェックの個人の結果は、取り消していない実施の記録を
 * 指すことを読んで確かめ、triggerも最初の版で同じ条件を確かめる。理由、異常の所見の有無、意見、措置を暗号化できないか
 * 前の版を開けなければ、書かずに `health_record_content_unavailable` を返す。
 */
export class RecordHealthRecord {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!props.decidedByHuman) {
      return new ForbiddenError("health_human_handler_required")
    }

    if (!props.scopes.has(new HealthRecordTypeValue({ value: props.type }).scope)) {
      return new NotFoundError("health_record_not_found")
    }

    const command = new HealthRecordValue(
      omitKeys(props, [
        "key",
        "today",
        "decidedByHuman",
        "scopes",
        "isEmployeeRegistered",
        "areWorkingTimeRecordsOwned",
        "workingTimeGuard",
      ]),
    )

    const replay = await this.deps.recordsRepository.load(props.id, props.key, this.deps.contents)

    if (replay instanceof ApplicationError) {
      return replay
    }

    if (replay) {
      return replay.isSameAs(command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.recordsRepository.readState(props.id, {
      scopes: props.scopes,
      contents: this.deps.contents,
    })

    if (state instanceof ApplicationError) {
      return state
    }

    if (props.expected_revision > 0 && !state) {
      return new NotFoundError("health_record_not_found")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const roundExists =
      props.type !== "stress_check_result" ||
      props.status === "voided" ||
      (await this.deps.recordsRepository.hasOpenRound(
        props.round_id,
        props.stress_timeline?.conducted_at.slice(0, 10),
      ))

    const context = {
      today: props.today,
      decidedByHuman: props.decidedByHuman,
      roundExists,
    }

    const record = state
      ? state.change(command, context)
      : HealthRecordEntity.open(command, context)

    if (record instanceof ApplicationError) {
      return record
    }

    if (props.type !== "stress_check_round" && !props.isEmployeeRegistered) {
      return new NotFoundError("employee_not_found")
    }

    if (
      props.type === "interview" &&
      props.working_time &&
      props.status === "recorded" &&
      !props.areWorkingTimeRecordsOwned
    ) {
      return new NotFoundError("working_time_not_found")
    }

    return this.deps.recordsRepository.save(
      record,
      props.key,
      this.deps.contents,
      props.workingTimeGuard,
    )
  }
}
