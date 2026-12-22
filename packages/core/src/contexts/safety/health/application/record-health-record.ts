import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { healthRecordRules } from "@open-base/core/safety/health/lib/health-record-rules"
import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import type { HealthRecordSealContext } from "@open-base/core/safety/health/interface/ports/health-record-sealer"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"

type HealthAccessAction =
  | "listed"
  | "read"
  | "recorded"
  | "audit_read"
  | "erased"
  | "retention_read"
  | "resealed"
type HealthRecordReference = Readonly<{
  type:
    | "checkup"
    | "interview"
    | "stress_check_round"
    | "stress_check_result"
    | "access_event"
    | "employee"
  id: string
  revision: number
}>
type HealthHandlerAccess<Effect> = Readonly<{
  guards: ReadonlyArray<Effect>
  accountId: string
  employeeId: string
  requestId: string
  now: Date
  scopes: ReadonlyArray<HealthScope>
  record: (
    action: Exclude<HealthAccessAction, "resealed">,
    scope: HealthScope | null,
    subjectEmployeeId: string | null,
    records: ReadonlyArray<HealthRecordReference>,
  ) => Effect
}>

type HealthRecordAccess<Effect> = HealthHandlerAccess<Effect> & HealthRecordSealContext

type Deps = Readonly<{
  access: HealthRecordAccess<WriteEffect>

  recordsRepository: HealthRecordRepository

  /** 合成側が担当者の判定、Companyの名簿、勤務の記録の公開操作から用意する。 */

  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  /** 担当者の判定（`resolveHealthHandler`）が返した受け持つ範囲。 */
  scopes: ReadonlySet<HealthScope>
  /**
   * 記録の従業員がCompanyの名簿にいることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。退職した人の記録も
   * 残すので、在籍は求めない。
   */
  checkEmployee: (employeeId: string) => Promise<readonly WriteEffect[] | NotFoundError>
  /**
   * 労働時間の状況として参照する勤務の記録の識別子が、その従業員の記録を指すことを勤務の公開操作で確かめ、同じバッチで
   * 確かめる文を返す。時間は受け取らない。
   */
  checkWorkingTime: (
    employeeId: string,
    recordIds: readonly string[],
  ) => Promise<readonly WriteEffect[] | NotFoundError>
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
        conducted_on: string
        working_time: { period_from: string; period_to: string; record_ids: string[] } | null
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
  }
>

/**
 * 担当者が健康の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。受け持たない範囲の
 * 記録と無い記録は同じく見つからないとし、読んだ版が保存の時にも最新であることを同じバッチで確かめる。ストレスチェック
 * の個人の結果は、取り消していない実施の記録を指すことを同じバッチでも確かめる。理由、異常の所見の有無、意見、措置を
 * 暗号化できないか前の版を開けなければ、書かずに `health_record_content_unavailable` を返す。
 */
export class RecordHealthRecord {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!this.deps.decidedByHuman) {
      return new ForbiddenError("health_human_handler_required")
    }

    if (!this.deps.scopes.has(healthRecordRules.HEALTH_RECORD_SCOPES[props.type])) {
      return new NotFoundError("health_record_not_found")
    }

    const replay = await this.deps.recordsRepository.load(props.id, props.key, this.deps.access)

    if (replay instanceof ApplicationError) {
      return replay
    }

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const state = await this.deps.recordsRepository.readState(props.id, this.deps.access)

    if (state instanceof ApplicationError) {
      return state
    }

    if (props.expected_revision > 0 && !state) {
      return new NotFoundError("health_record_not_found")
    }

    if ((state?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("catalog_write_conflict")
    }

    const roundId = props.type === "stress_check_result" ? props.round_id : null

    const roundExists =
      roundId === null
        ? true
        : await this.deps.recordsRepository.hasOpenRound(roundId, this.deps.access)

    const record = HealthRecordEntity.change(state, omitKeys(props, ["key"]), {
      today: this.deps.today,
      decidedByHuman: this.deps.decidedByHuman,
      roundExists,
    })

    if (record instanceof ApplicationError) {
      return record
    }

    const references: WriteEffect[] = [
      this.deps.recordsRepository.requireRevision(props.id, state?.revision ?? 0),
    ]

    if (roundId !== null) {
      references.push(this.deps.recordsRepository.requireOpenRound(roundId))
    }

    if (props.type !== "stress_check_round") {
      const employee = await this.deps.checkEmployee(props.employee_id)

      if (employee instanceof ApplicationError) {
        return employee
      }

      references.push(...employee)
    }

    if (props.type === "interview" && props.working_time) {
      const workingTime = await this.deps.checkWorkingTime(
        props.employee_id,
        props.working_time.record_ids,
      )

      if (workingTime instanceof ApplicationError) {
        return workingTime
      }

      references.push(...workingTime)
    }

    return this.deps.recordsRepository.save(record, props.key, references, this.deps.access)
  }
}
