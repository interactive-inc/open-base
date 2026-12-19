import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { type ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/domain/policies/restore-execution-authorization-snapshot.policy"
import { openAuthorizedExecution } from "@open-base/core/system/workflow/interface/operations/open-authorized-execution"
import { openAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import { RecordSourceRetirementEntity } from "@open-base/core/system/record/domain/entities/record-source-retirement.entity"

type Context = SystemD1Context &
  Readonly<{
    assertions: ReadonlyArray<D1PreparedStatement>
  }>

/** 撤去確定と監査を実行許可の消費へ接続し、停止世代ごとに一度だけ保存する。 */
export class RecordSourceRetirementRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async finalize(
    input: Readonly<{
      retirement: RecordSourceRetirementEntity
      authorization: ExecutionAuthorizationSnapshot
      executionGuards: ReadonlyArray<D1PreparedStatement>
    }>,
  ): Promise<true | Error> {
    const snapshot = input.retirement.snapshot
    const authorization = input.authorization
    if (
      this.c.assertions.length === 0 ||
      input.executionGuards.length === 0 ||
      authorization.id !== snapshot.executionAuthorizationId ||
      authorization.caseId !== snapshot.caseId ||
      authorization.operationKey !== "system.record.retire" ||
      authorization.proposalDigest !== snapshot.proposalDigest ||
      authorization.grantedToAccountId !== snapshot.actorAccountId
    )
      return new Error("record retirement execution authority differs")
    const audit = input.retirement.audit()
    if (audit instanceof Error) return audit
    const executionWindow = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
          max(${authorization.grantedAt.getTime()}, CAST(round((julianday('now')-2440587.5)*86400000) AS INTEGER)) < ${authorization.expiresAt.getTime()}
          THEN 1 ELSE json_extract('{}','record_retirement_authorization_expired') END`,
    )
    return openAuthorizedExecution(this.c).execute({
      authorization,
      proposalDigest: authorization.proposalDigest,
      executedAt: new Date(snapshot.finalizedAt),
      operationStatements: [...this.c.assertions, ...input.executionGuards, executionWindow],
      completionStatements: [
        ...openAuditWriter(this.c).prepareAppend(audit),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_record_source_retirements
          (id,freeze_id,plan_id,terminal_receipt_id,proposal_id,case_id,execution_authorization_id,audit_event_id,snapshot_json)
          VALUES (${snapshot.id},${snapshot.freezeId},${snapshot.planId},${snapshot.terminalReceiptId},${snapshot.proposalId},${snapshot.caseId},${snapshot.executionAuthorizationId},${snapshot.auditEventId},${JSON.stringify(snapshot)})`,
        ),
        ...this.c.assertions,
        executionWindow,
      ],
    })
  }

  async findByFreeze(freezeId: string): Promise<RecordSourceRetirementEntity | null | Error> {
    if (this.c.assertions.length === 0)
      return new Error("record retirement read authority required")
    try {
      const statements = [
        ...this.c.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM system_record_source_retirements WHERE freeze_id=${freezeId}`,
        ),
        ...this.c.assertions,
      ]
      const results = await this.c.env.DB.batch<{ snapshot_json: string }>(statements)
      if (results.length !== statements.length || results.some((result) => !result.success))
        return new Error("record retirement read failed")
      const row = results[this.c.assertions.length]?.results[0]
      return row === undefined
        ? null
        : RecordSourceRetirementEntity.restore(JSON.parse(row.snapshot_json))
    } catch (cause) {
      return new Error("record retirement read failed", { cause })
    }
  }
}
