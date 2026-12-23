import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"
import { type AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import { ExecuteAuthorizedCase } from "@open-base/core/system/workflow/interface/operations/execute-authorized-case"
import { PrepareAttachmentPreservation } from "@open-base/core/system/attachment/interface/operations/prepare-attachment-preservation"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import type { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import type { AttachmentProof } from "@open-base/core/system/attachment/domain/values/attachments/attachment-proof.value"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"

type OperationOptions = Readonly<{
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

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      find: this.find.bind(this, options),
      findExecuted: this.findExecuted.bind(this, options),
      authorize: this.authorize.bind(this, options),
      prepareWrite: this.prepareWrite.bind(this, options),
      executeAuthorized: this.executeAuthorized.bind(this, options),
    })
  }

  async find(
    options: OperationOptions,
    command: Command,
  ): Promise<PreservedRecordEntity | null | Error> {
    const proposal = await RecordPreservationProposalValue.create(command)

    if (proposal instanceof Error) {
      return proposal
    }

    return this.findExecuted(options, proposal)
  }

  async findExecuted(
    options: OperationOptions,
    proposal: RecordPreservationProposalValue,
  ): Promise<PreservedRecordEntity | null | Error> {
    if (
      options.authorization.operationKey !== "system.record.preserve" ||
      options.authorization.grantedToAccountId !== proposal.actorAccountId ||
      options.authorization.proposalDigest !== proposal.digest.toString()
    ) {
      return new Error("record replay authorization does not match")
    }

    const existing = await new PreservedRecordRepository(this.c).findMatchingProposal(
      options,
      proposal,
    )

    if (existing === null || existing instanceof Error) {
      return existing
    }

    try {
      const batches = await this.c.env.DB.batch([
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_execution_authorizations a JOIN system_cases c ON c.id = a.case_id
          WHERE a.id = ${options.authorization.id} AND a.case_id = ${options.authorization.caseId} AND a.proposal_digest = ${proposal.digest.toString()}
            AND a.granted_to_account_id = ${proposal.actorAccountId} AND a.operation_key = 'system.record.preserve'
            AND a.used_at = ${Date.parse(existing.finalizedAt)} AND c.status = 'executed' AND c.proposal_digest = a.proposal_digest
            AND c.subject_context = 'system' AND c.subject_kind = 'record-preservation'
            AND c.subject_id = ${existing.id} AND c.subject_version = '1'
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
      ])

      if (
        batches.length !== options.assertions.length + 1 ||
        batches.some((batch) => !batch.success)
      ) {
        return new Error("record replay execution proof failed")
      }

      return existing
    } catch (cause) {
      return new Error("record replay execution proof failed", { cause })
    }
  }

  async authorize(options: OperationOptions): Promise<void | Error> {
    try {
      if (options.assertions.length === 0) {
        return new Error("record authorization is required")
      }

      const batch = await this.c.env.DB.batch([...options.assertions])

      if (batch.length !== options.assertions.length || batch.some((result) => !result.success)) {
        return new Error("record authorization failed")
      }
    } catch (cause) {
      return new Error("record authorization failed", { cause })
    }
  }

  prepareWrite(options: OperationOptions, input: WriteInput): ReadonlyArray<D1PreparedStatement> {
    return [
      ...new PreservedRecordDisclosurePolicyRepository(this.c).preparePublish(
        options,
        input.command.disclosure,
        input.policyAudit,
      ),
      ...new PrepareAttachmentPreservation(this.c).execute({
        preservation: input.command.preservation,
        audit: input.holdAudit,
        assertions: options.assertions,
      }),
      ...new PreservedRecordRepository(this.c).prepareFinalize(
        options,
        input.command.record,
        input.recordAudit,
        input.attachment,
      ),
    ]
  }

  /** 承認済み内容の保全と実行許可の消費を一つのtransactionで確定する。 */
  async executeAuthorized(options: OperationOptions, input: WriteInput): Promise<true | Error> {
    const record = preservedRecordFields(input.command.record)

    if (
      options.assertions.length === 0 ||
      options.executionGuards.length === 0 ||
      options.authorization.operationKey !== "system.record.preserve" ||
      options.authorization.grantedToAccountId !== record.actorAccountId
    ) {
      return new Error("record execution authorization does not match")
    }

    const proposal = await RecordPreservationProposalValue.create(input.command)

    if (proposal instanceof Error) {
      return proposal
    }

    return new ExecuteAuthorizedCase(this.c).execute({
      authorization: options.authorization,
      proposalDigest: proposal.digest.toString(),
      executedAt: new Date(record.finalizedAt),
      operationStatements: [
        this.currentExecutionGuard(options, record.finalizedAt),
        ...options.executionGuards,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_cases WHERE id = ${options.authorization.caseId}
            AND subject_context = 'system' AND subject_kind = 'record-preservation'
            AND subject_id = ${record.id} AND subject_version = '1'
        ) THEN 1 ELSE json_extract('', '$') END`,
        ),
        ...this.prepareWrite(options, input),
        this.currentExecutionGuard(options, record.finalizedAt),
      ],
    })
  }
  private currentExecutionGuard(
    options: OperationOptions,
    finalizedAt: string,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`WITH evaluation AS (
      SELECT CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) AS at
    ) SELECT CASE WHEN EXISTS (
      SELECT 1 FROM evaluation WHERE at >= ${options.authorization.grantedAt.getTime()} AND at < ${options.authorization.expiresAt.getTime()} AND at >= ${Date.parse(finalizedAt)}
    ) THEN 1 ELSE json_extract('', '$') END`,
    )
  }
}
