import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"

type Deps = Readonly<{
  approval: VerifyApprovedSubmission
  employees: EmployeeDirectory
  regulationsRepository: RegulationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "rule" | "work_rules" | "overtime_agreement" | "agreement"
  title: string
  body: string
  effective_from: string
  effective_until: string | null
  limits: {
    key: string
    label: string
    value: number
    unit: "minutes" | "hours" | "days" | "times"
  }[]
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  renewal: { owner_employee_id: string; notice_days: number } | null
  amendment_summary: string | null
  change:
    | { type: "drafted" }
    | { type: "established"; application_number: number }
    | { type: "cancelled" }
  reason: string
  key: string
  accountId: string
  procedure: string | undefined
  today: string
  at: Date
}>

/**
 * 規程か協定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を確かめる。更新の担当者を決めるか変える下書きでは、その人が今日在籍していることをCompanyで
 * 確かめる。新しく足す原本は、保存の側がSystemの添付の内容と名前で固定し、同じバッチで紐付ける。
 */
export class RecordRegulation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "accountId", "procedure", "today", "at"])
    const loaded = await this.deps.regulationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(RegulationEntity.commandOf(replay.snapshot), command)
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("regulation_revision_conflict")
    }

    const change = props.change
    const renewal = props.renewal

    if (
      RegulationEntity.requiresRenewalOwner(latest, command) &&
      renewal !== null &&
      !(await this.deps.employees.allActiveOn(
        [renewal.owner_employee_id],
        CalendarDateValue.restore(props.today),
      ))
    ) {
      return new ConflictError("regulation_renewal_owner_unavailable")
    }

    const authorization =
      change.type === "established" && latest?.status === "draft" && recordedAt
        ? await this.deps.approval.execute({
            number: change.application_number,
            author: latest.drafted_by,
            submittedAt: recordedAt,
            accountId: props.accountId,
            procedure: props.procedure,
            at: props.at,
          })
        : null

    if (authorization instanceof UnavailableError) {
      return new UnavailableError("regulation_approval_unavailable", undefined, {
        cause: authorization,
      })
    }

    if (authorization instanceof ApplicationError) {
      return new ConflictError("regulation_approval_invalid", undefined, { cause: authorization })
    }

    const regulation = RegulationEntity.change(latest, command, {
      accountId: props.accountId,
      approval: authorization?.approval ?? null,
    })

    if (regulation instanceof ApplicationError) {
      return regulation
    }

    return this.deps.regulationsRepository.save(regulation, props.key)
  }
}
