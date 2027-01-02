import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { RegulationRepository } from "@open-base/core/regulation/regulation/infrastructure/repositories/regulation.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { RegulationEntity } from "@open-base/core/regulation/regulation/domain/entities/regulation.entity"
import { RegulationChangeValue } from "@open-base/core/regulation/regulation/domain/values/regulation-change.value"

type Deps = Readonly<{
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
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 更新の担当者が今日在籍しているか。担当者がいなければ真。 */
  isRenewalOwnerActive: boolean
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
    const command = new RegulationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      kind: props.kind,
      title: props.title,
      body: props.body,
      effective_from: props.effective_from,
      effective_until: props.effective_until,
      limits: props.limits,
      documents: props.documents,
      renewal: props.renewal,
      amendment_summary: props.amendment_summary,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.regulationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("regulation_revision_conflict")
    }

    if (
      command.changesRenewalOwner(loaded.latest?.version ?? null) &&
      !props.isRenewalOwnerActive
    ) {
      return new ConflictError("regulation_renewal_owner_unavailable")
    }

    const approval =
      props.change.type === "established" && loaded.latest?.status === "draft" && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.draftedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("regulation_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("regulation_approval_invalid", undefined, { cause: approval })
    }

    const regulation = loaded.latest
      ? loaded.latest.change(command, { accountId: props.accountId, approval })
      : RegulationEntity.open(command, { accountId: props.accountId })

    if (regulation instanceof ApplicationError) {
      return regulation
    }

    return this.deps.regulationsRepository.save(regulation, props.key)
  }
}
