import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/domain/policies/restore-execution-authorization-snapshot.policy"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/domain/policies/restore-attachment-preservation-snapshot.policy"
import { openAuthorizedExecution } from "@open-base/core/system/workflow/interface/operations/open-authorized-execution"
import { openAttachmentPreservation } from "@open-base/core/system/attachment/interface/operations/open-attachment-preservation"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import type { AttachmentProof } from "@open-base/core/system/attachment/interface/ports/attachment-proof"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type Context = SystemD1Context &
  Readonly<{
    assertions: readonly [D1PreparedStatement, ...D1PreparedStatement[]]
    authorization: ExecutionAuthorizationSnapshot
    executionGuards: readonly [D1PreparedStatement, ...D1PreparedStatement[]]
  }>
type Command = Readonly<{
  record: PreservedRecordEntity
  disclosure: PreservedRecordDisclosurePolicyEntity
  preservation: AttachmentPreservationSnapshot
}>

type WriteInput = Readonly<{
  command: Command
  recordAudit: SystemAuditEventProps
  policyAudit: SystemAuditEventProps
  holdAudit: SystemAuditEventProps
  attachment: AttachmentProof
}>

/** 保全確定の資格検査・再送照合・一括保存をD1 transactionで行う。 */
export class FinalizePreservedRecordPersistenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(command: Command): Promise<PreservedRecordEntity | null | Error> {
    const proposal = await RecordPreservationProposalValue.create(command)
    if (proposal instanceof Error) return proposal
    return this.findExecuted(proposal)
  }

  async findExecuted(
    proposal: RecordPreservationProposalValue,
  ): Promise<PreservedRecordEntity | null | Error> {
    if (
      this.c.authorization.operationKey !== "system.record.preserve" ||
      this.c.authorization.grantedToAccountId !== proposal.props.actorAccountId ||
      this.c.authorization.proposalDigest !== proposal.props.digest.toString()
    )
      return new Error("record replay authorization does not match")
    const existing = await new PreservedRecordRepository(this.c).findMatchingProposal(proposal)
    if (existing === null || existing instanceof Error) return existing
    try {
      const batches = await this.c.env.DB.batch([
        ...this.c.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_execution_authorizations a JOIN system_cases c ON c.id = a.case_id
          WHERE a.id = ${this.c.authorization.id} AND a.case_id = ${this.c.authorization.caseId} AND a.proposal_digest = ${proposal.props.digest.toString()}
            AND a.granted_to_account_id = ${proposal.props.actorAccountId} AND a.operation_key = 'system.record.preserve'
            AND a.used_at = ${Date.parse(existing.snapshot.finalizedAt)} AND c.status = 'executed' AND c.proposal_digest = a.proposal_digest
            AND c.subject_context = 'system' AND c.subject_kind = 'record-preservation'
            AND c.subject_id = ${existing.snapshot.id} AND c.subject_version = '1'
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
      ])
      if (
        batches.length !== this.c.assertions.length + 1 ||
        batches.some((batch) => !batch.success)
      )
        return new Error("record replay execution proof failed")
      return existing
    } catch (cause) {
      return new Error("record replay execution proof failed", { cause })
    }
  }

  async authorize(): Promise<void | Error> {
    try {
      if (this.c.assertions.length === 0) return new Error("record authorization is required")
      const batch = await this.c.env.DB.batch([...this.c.assertions])
      if (batch.length !== this.c.assertions.length || batch.some((result) => !result.success))
        return new Error("record authorization failed")
    } catch (cause) {
      return new Error("record authorization failed", { cause })
    }
  }

  prepareWrite(input: WriteInput): ReadonlyArray<D1PreparedStatement> {
    return [
      ...new PreservedRecordDisclosurePolicyRepository(this.c).preparePublish(
        input.command.disclosure,
        input.policyAudit,
      ),
      ...openAttachmentPreservation(this.c).prepareWrite(
        input.command.preservation,
        input.holdAudit,
      ),
      ...new PreservedRecordRepository(this.c).prepareFinalize(
        input.command.record,
        input.recordAudit,
        input.attachment,
      ),
    ]
  }

  /** 承認済み内容の保全と実行許可の消費を一つのtransactionで確定する。 */
  async executeAuthorized(input: WriteInput): Promise<true | Error> {
    const record = input.command.record.snapshot
    if (
      this.c.assertions.length === 0 ||
      this.c.executionGuards.length === 0 ||
      this.c.authorization.operationKey !== "system.record.preserve" ||
      this.c.authorization.grantedToAccountId !== record.actorAccountId
    )
      return new Error("record execution authorization does not match")
    const proposal = await RecordPreservationProposalValue.create(input.command)
    if (proposal instanceof Error) return proposal
    return openAuthorizedExecution(this.c).execute({
      authorization: this.c.authorization,
      proposalDigest: proposal.props.digest.toString(),
      executedAt: new Date(record.finalizedAt),
      operationStatements: [
        this.currentExecutionGuard(record.finalizedAt),
        ...this.c.executionGuards,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_cases WHERE id = ${this.c.authorization.caseId}
            AND subject_context = 'system' AND subject_kind = 'record-preservation'
            AND subject_id = ${record.id} AND subject_version = '1'
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
        ...this.prepareWrite(input),
        this.currentExecutionGuard(record.finalizedAt),
      ],
    })
  }
  private currentExecutionGuard(finalizedAt: string): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH evaluation AS (
      SELECT CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) AS at
    ) SELECT CASE WHEN EXISTS (
      SELECT 1 FROM evaluation WHERE at >= ${this.c.authorization.grantedAt.getTime()} AND at < ${this.c.authorization.expiresAt.getTime()} AND at >= ${Date.parse(finalizedAt)}
    ) THEN 1 ELSE json_extract('', '$') END`,
    )
  }
}
