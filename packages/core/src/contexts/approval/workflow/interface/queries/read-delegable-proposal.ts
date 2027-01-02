import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { PendingDecisionSql } from "@open-base/core/approval/workflow/interface/queries/pending-decision-sql"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  number: number
  version: number
  type: Readonly<{ context: string; kind: string }>
  delegatorAccountId: string
  delegateAccountId: string
  at: Date
}>

/**
 * 一つの提案の版だけを委任するため、番号と版から手続きと対象を引く。対象が提案の系列と版を指す案件に限る。
 * 本人が判断できない案件、代理できない段階、委任先を外した段階では、番号を知っていても見つからない。
 */
export class ReadDelegableProposal {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`
        SELECT proposal.series_id, proposal.procedure_key, workflow_case.id AS case_id, current_task.task_key, current_task.round FROM system_proposal_numbers AS number
        JOIN system_proposals AS proposal ON proposal.series_id = number.series_id
        JOIN system_proposal_cases AS link ON link.proposal_id = proposal.id
        JOIN system_cases AS workflow_case ON workflow_case.id = link.case_id
        JOIN system_decision_tasks AS current_task ON current_task.case_id = workflow_case.id AND current_task.outcome IS NULL
        WHERE number.number = ${props.number} AND proposal.version = ${props.version}
          AND workflow_case.subject_context = ${props.type.context}
          AND workflow_case.subject_kind = ${props.type.kind}
          AND workflow_case.subject_id = proposal.series_id
          AND workflow_case.subject_version = CAST(proposal.version AS TEXT)
          AND ${new PendingDecisionSql().forNewDelegation({ ...props, expectedTask: null })}
      `,
      ).first<{
        series_id: string
        procedure_key: string
        case_id: string
        task_key: string
        round: number
      }>()

      return row === null
        ? null
        : {
            pendingTask: { caseId: row.case_id, key: row.task_key, round: row.round },
            procedureKey: new ProcedureKeyValue({ value: row.procedure_key }).value,
            subject: {
              context: props.type.context,
              kind: props.type.kind,
              id: row.series_id,
              version: String(props.version),
            },
          }
    } catch (cause) {
      return new UnavailableError("delegation_unavailable", undefined, { cause })
    }
  }
}
