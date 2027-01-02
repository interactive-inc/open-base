import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { ErasureChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/erasure-change.value"
import type { CandidateErasureRepository } from "@open-base/core/recruitment/recruitment/infrastructure/repositories/candidate-erasure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CandidateErasureEntity } from "@open-base/core/recruitment/recruitment/domain/entities/candidate-erasure.entity"

type Deps = Readonly<{
  candidateErasureRepository: CandidateErasureRepository
}>

type Props = Readonly<{
  candidate_id: string
  basis: "retention_expired" | "candidate_request"
  key: string
  application_number?: number | undefined
  prepare_approval?: true | undefined
  procedure?: string | undefined
  accountId?: string | undefined
  submission?: SubmissionEvidence | ApplicationError | null
  today: string
}>

/**
 * 候補者の情報を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。
 * 消去済みの候補者を別の依頼で消そうとしたら、消去済みとして返す。
 */
export class EraseCandidate {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.candidateErasureRepository.load(props.candidate_id, props.key)

    if (loaded.replay) {
      return !props.prepare_approval &&
        loaded.replay.application_number === props.application_number &&
        loaded.replay.candidate_id === props.candidate_id &&
        loaded.replay.basis === props.basis
        ? loaded.replay
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.erased) {
      return new ConflictError("recruitment_candidate_erased")
    }

    const erasure = CandidateErasureEntity.plan(
      new ErasureChangeValue({ candidate_id: props.candidate_id, basis: props.basis }),
      loaded.targets,
      props.today,
    )

    if (erasure instanceof ApplicationError) {
      return erasure
    }

    if (!erasure.documents.length) {
      if (props.prepare_approval || props.application_number !== undefined) {
        return new ConflictError("recruitment_erasure_approval_not_applicable")
      }

      return this.deps.candidateErasureRepository.save(erasure, props.key)
    }

    if (!props.accountId || (!props.prepare_approval && props.application_number === undefined)) {
      return new ConflictError("recruitment_erasure_approval_required")
    }

    if (!props.procedure) {
      return new UnavailableError("recruitment_erasure_approval_unavailable")
    }

    const targets = erasure.applications
      .map((item) => ({ id: item.id, revision: item.revision }))
      .sort((a, b) => a.id.localeCompare(b.id))

    const payload = {
      candidate_id: props.candidate_id,
      erasure_basis: props.basis,
      applications_hash: await toSha256Hex(JSON.stringify(targets)),
      documents_hash: await toSha256Hex(JSON.stringify(erasure.documents)),
    }

    if (props.prepare_approval) {
      return {
        procedure: props.procedure,
        approval_payload: payload,
        document_count: erasure.documents.length,
      }
    }

    const submittedAt = erasure.applications
      .map((item) => item.recordedAt ?? "")
      .sort((a, b) => a.localeCompare(b))
      .at(-1)

    if (!submittedAt) {
      return new ConflictError("recruitment_erasure_approval_invalid")
    }

    const approval = ApprovedSubmission.verify({
      submission: props.submission ?? null,
      procedure: props.procedure,
      author: props.accountId,
      submittedAt,
    })

    if (approval instanceof ApplicationError) {
      return approval
    }

    if (!approval.matches(props.application_number, payload)) {
      return new ConflictError("recruitment_erasure_approval_invalid")
    }

    return this.deps.candidateErasureRepository.save(erasure, props.key, { approval, payload })
  }
}
