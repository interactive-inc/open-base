import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import { type SystemCaseSnapshot } from "@open-base/core/system/workflow/lib/cases/system-case-snapshot"
import { type ProposalSnapshot } from "@open-base/core/system/workflow/lib/cases/proposal-snapshot"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"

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
    const workflowCase = input.workflowCase
    const authorization = input.authorization
    const proposal = input.proposal
    const finalizedAt = Date.parse(record.finalizedAt)

    if (
      workflowCase.status !== "executed" ||
      workflowCase.subject.context !== "system" ||
      workflowCase.subject.kind !== "record-preservation" ||
      workflowCase.subject.id !== record.id ||
      workflowCase.subject.version !== "1" ||
      workflowCase.id !== authorization.caseId ||
      authorization.operationKey !== "system.record.preserve" ||
      authorization.grantedToAccountId !== record.actorAccountId ||
      proposal.createdByAccountId !== record.actorAccountId ||
      workflowCase.createdByAccountId !== proposal.createdByAccountId ||
      authorization.usedAt?.getTime() !== finalizedAt ||
      workflowCase.updatedAt.getTime() !== finalizedAt ||
      proposal.createdAt.getTime() > workflowCase.createdAt.getTime() ||
      workflowCase.createdAt.getTime() > authorization.grantedAt.getTime()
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
      digest !== proposal.digest ||
      digest !== workflowCase.proposalDigest ||
      digest !== authorization.proposalDigest ||
      intent.canonical.toString() !== proposal.bodyJson
    ) {
      return new Error("preserved record execution content does not match")
    }

    return new PreservedRecordExecutionProofValue(
      Object.freeze({
        recordId: record.id,
        caseId: workflowCase.id,
        proposalId: proposal.id,
        proposalSeriesId: proposal.seriesId,
        proposalVersion: proposal.version,
        proposalDigest: digest,
        authorizationId: authorization.id,
        executedByAccountId: record.actorAccountId,
        executedAt: record.finalizedAt,
      }),
    )
  }
}
