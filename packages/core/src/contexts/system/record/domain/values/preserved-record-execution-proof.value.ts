import { preservedRecordFields } from "@open-base/core/system/record/lib/preserved-record-fields"
import { type SystemCaseSnapshot } from "@open-base/core/system/workflow/lib/system-case-snapshot"
import { type ProposalSnapshot } from "@open-base/core/system/workflow/lib/proposal-snapshot"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/execution-authorization-snapshot"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachment-preservation-snapshot"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/record-preservation-proposal.value"

type Input = Readonly<{
  record: PreservedRecordEntity
  initialDisclosure: PreservedRecordDisclosurePolicyEntity
  initialPreservation: AttachmentPreservationSnapshot
  authorization: ExecutionAuthorizationSnapshot
  proposal: ProposalSnapshot
  workflowCase: SystemCaseSnapshot
}>
type Props = Readonly<{
  recordId: string
  caseId: string
  proposalId: string
  proposalSeriesId: string
  proposalVersion: number
  proposalDigest: string
  authorizationId: string
  executedByAccountId: string
  executedAt: string
}>

/** 保存時の原文・条件を再構成し、実際に消費した実行許可と提案版の対応を証明する。 */
export class PreservedRecordExecutionProofValue {
  readonly recordId
  readonly caseId
  readonly proposalId
  readonly proposalSeriesId
  readonly proposalVersion
  readonly proposalDigest
  readonly authorizationId
  readonly executedByAccountId
  readonly executedAt

  private constructor(props: Props) {
    this.recordId = props.recordId
    this.caseId = props.caseId
    this.proposalId = props.proposalId
    this.proposalSeriesId = props.proposalSeriesId
    this.proposalVersion = props.proposalVersion
    this.proposalDigest = props.proposalDigest
    this.authorizationId = props.authorizationId
    this.executedByAccountId = props.executedByAccountId
    this.executedAt = props.executedAt
    Object.freeze(this)
  }

  static async create(input: Input): Promise<PreservedRecordExecutionProofValue | Error> {
    const record = preservedRecordFields(input.record)
    const finalizedAt = Date.parse(record.finalizedAt)

    if (
      input.workflowCase.status !== "executed" ||
      input.workflowCase.subject.context !== "system" ||
      input.workflowCase.subject.kind !== "record-preservation" ||
      input.workflowCase.subject.id !== record.id ||
      input.workflowCase.subject.version !== "1" ||
      input.workflowCase.id !== input.authorization.caseId ||
      input.authorization.operationKey !== "system.record.preserve" ||
      input.authorization.grantedToAccountId !== record.actorAccountId ||
      input.proposal.createdByAccountId !== record.actorAccountId ||
      input.workflowCase.createdByAccountId !== input.proposal.createdByAccountId ||
      input.authorization.usedAt?.getTime() !== finalizedAt ||
      input.workflowCase.updatedAt.getTime() !== finalizedAt ||
      input.proposal.createdAt.getTime() > input.workflowCase.createdAt.getTime() ||
      input.workflowCase.createdAt.getTime() > input.authorization.grantedAt.getTime()
    ) {
      return new Error("preserved record execution references do not match")
    }

    const intent = await RecordPreservationProposalValue.create({
      record: input.record,
      disclosure: input.initialDisclosure,
      preservation: input.initialPreservation,
    })

    if (intent instanceof Error) {
      return intent
    }

    const digest = intent.digest.toString()

    if (
      digest !== input.proposal.digest ||
      digest !== input.workflowCase.proposalDigest ||
      digest !== input.authorization.proposalDigest ||
      intent.canonical.toString() !== input.proposal.bodyJson
    ) {
      return new Error("preserved record execution content does not match")
    }

    return new PreservedRecordExecutionProofValue(
      Object.freeze({
        recordId: record.id,
        caseId: input.workflowCase.id,
        proposalId: input.proposal.id,
        proposalSeriesId: input.proposal.seriesId,
        proposalVersion: input.proposal.version,
        proposalDigest: digest,
        authorizationId: input.authorization.id,
        executedByAccountId: record.actorAccountId,
        executedAt: record.finalizedAt,
      }),
    )
  }
}
