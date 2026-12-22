import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"

type Deps = Readonly<{
  accountId: string
  now: Date
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: WriteEffect }>
  isActiveEmployee: (id: string) => Promise<boolean>
  attachmentAdapter: RegulationAttachmentAdapter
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
}>

/**
 * 規程か協定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を合成側で確かめ、同じバッチで照合する。更新の担当者を決めるか変える下書きでは、その人が
 * 今日在籍していることをCompanyで確かめる。新しく足す原本はSystemの添付の内容と名前で固定し、同じバッチで紐付ける。
 */
export class RecordRegulation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.regulationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(RegulationEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("regulation_revision_conflict")
    }

    const change = props.change
    const renewal = props.renewal

    if (
      RegulationEntity.requiresRenewalOwner(latest, props) &&
      renewal !== null &&
      !(await this.deps.isActiveEmployee(renewal.owner_employee_id))
    ) {
      return new ConflictError("regulation_renewal_owner_unavailable")
    }

    const authorization =
      change.type === "established" && latest?.status === "draft" && recordedAt
        ? await this.deps.authorize(change.application_number, latest.drafted_by, recordedAt)
        : null

    const regulation = RegulationEntity.change(latest, omitKeys(props, ["key"]), {
      accountId: this.deps.accountId,
      approval: authorization?.approval ?? null,
    })

    if (regulation instanceof ApplicationError) {
      return regulation
    }

    const references = authorization ? [authorization.guard] : []

    if (regulation.addedDocuments.length > 0) {
      const documents = await this.deps.attachmentAdapter.documents({
        added: regulation.addedDocuments,
        accountId: this.deps.accountId,
        now: this.deps.now,
      })

      if (documents instanceof ApplicationError) {
        return documents
      }

      references.push(...documents)
    }

    return this.deps.regulationsRepository.save(regulation, props.key, references)
  }
}
