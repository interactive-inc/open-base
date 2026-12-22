import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import type { PreparedSystemAuditDisclosure } from "@open-base/core/system/audit/interface/queries/authorize-system-audit-disclosure"
import { FindPreservedRecordExecutionProofAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/find-preserved-record-execution-proof.adapter"
import { ReadPreservedRecordApprovalHistoryAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-preserved-record-approval-history.adapter"
import { ReadPreservedRecordRetentionHistoryAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-preserved-record-retention-history.adapter"
import { ReadPreservedRecordDisclosureHistoryAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-preserved-record-disclosure-history.adapter"
import { ReadPreservedRecordAuditReceiptsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-preserved-record-audit-receipts.adapter"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>
type Input = Readonly<{
  record: PreservedRecordEntity
  accountId: string
  permissionKeys: ReadonlySet<string>
  at: Date
  auditDisclosure: PreparedSystemAuditDisclosure
}>

/** 原記録の確定根拠・承認・保持・開示履歴・参照先監査を揃え、最終開示前の検査を返す。 */
export class AssemblePreservedRecordDossierAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async assemble(options: OperationOptions, input: Input) {
    if (options.assertions.length === 0) {
      return new Error("record dossier authorization is required")
    }

    const storedRecord = await new PreservedRecordRepository(this.c).find(options, input.record.id)

    if (storedRecord instanceof Error) {
      return storedRecord
    }

    if (
      storedRecord === null ||
      JSON.stringify(preservedRecordFields(storedRecord)) !==
        JSON.stringify(preservedRecordFields(input.record))
    ) {
      return new Error("record dossier source does not match stored receipt")
    }

    const execution = await new FindPreservedRecordExecutionProofAdapter(this.c).find(
      options,
      input.record.id,
    )

    if (execution instanceof Error) {
      return execution
    }

    if (execution === null) {
      return new Error("record execution proof is missing")
    }

    const approval = await new ReadPreservedRecordApprovalHistoryAdapter(this.c).read({
      proof: execution,
      accountId: input.accountId,
      permissionKeys: input.permissionKeys,
      at: input.at,
    })

    if (approval instanceof Error) {
      return approval
    }

    const retention = await new ReadPreservedRecordRetentionHistoryAdapter(this.c).read(
      options,
      input.record,
    )

    if (retention instanceof Error) {
      return retention
    }

    const disclosure = await new ReadPreservedRecordDisclosureHistoryAdapter(this.c).read(
      options,
      input.record,
    )

    if (disclosure instanceof Error) {
      return disclosure
    }

    const auditIds = [
      input.record.auditEventId,
      ...disclosure.policies.map((policy) => policy.auditEventId),
      ...retention.preservations.flatMap((preservation) =>
        preservation.release === null
          ? [preservation.auditEventId]
          : [preservation.auditEventId, preservation.release.auditEventId],
      ),
    ]

    const audits = await new ReadPreservedRecordAuditReceiptsAdapter(this.c).read(
      auditIds,
      input.auditDisclosure,
    )

    if (audits instanceof Error) {
      return audits
    }

    const proof = execution

    const executionGuard = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
      (SELECT COUNT(*) FROM system_cases WHERE subject_context = 'system'
        AND subject_kind = 'record-preservation' AND subject_id = ${input.record.id} AND subject_version = '1'
        AND status = 'executed') = 1
      AND EXISTS (SELECT 1 FROM system_cases c
        JOIN system_proposal_cases link ON link.case_id = c.id
        JOIN system_execution_authorizations a ON a.case_id = c.id
        WHERE c.id = ${proof.caseId} AND link.proposal_id = ${proof.proposalId} AND a.id = ${proof.authorizationId}
          AND a.operation_key = 'system.record.preserve' AND a.used_at = ${Date.parse(proof.executedAt)}
          AND a.proposal_digest = ${proof.proposalDigest} AND a.granted_to_account_id = ${proof.executedByAccountId})
      THEN 1 ELSE json_extract('{}', 'record_execution_proof_changed') END`,
    )

    return Object.freeze({
      history: Object.freeze({
        record: preservedRecordFields(input.record),
        execution: proof,
        approval: {
          proposal: approval.proposal,
          tasks: approval.tasks,
          attestations: approval.attestations,
          candidates: approval.candidates,
          exclusions: approval.exclusions,
          delegations: approval.delegations,
        },
        preservations: retention.preservations,
        disclosurePolicies: disclosure.policies,
        auditReceipts: audits.events,
      }),
      guards: (at: Date) => [
        executionGuard,
        approval.guard(at),
        approval.attestationsGuard,
        approval.candidatesGuard,
        approval.delegationsGuard,
        approval.tasksGuard,
        retention.guard,
        disclosure.guard,
        ...audits.guards,
      ],
    })
  }
}
