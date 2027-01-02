import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{ at: Date }>

/**
 * 委任が、その時刻に、その案件の判断に効くかを確かめる条件。期間の中で、取り消されておらず、手続きを限るなら同じ手続き、
 * 案件を限るなら同じ対象と版のときだけ効く。`system_delegations` を `delegation`、`system_cases` を `workflow_case` の別名で
 * 読む問い合わせに入れる。
 */
export class EffectiveDelegationSql {
  execute(props: Props): SQL {
    return sql`(
      delegation.starts_at <= ${props.at.getTime()}
      AND delegation.ends_at > ${props.at.getTime()}
      AND (delegation.revoked_at IS NULL OR delegation.revoked_at > ${props.at.getTime()})
      AND (delegation.scope_context IS NULL OR (
        delegation.scope_context = workflow_case.subject_context
        AND delegation.scope_kind = workflow_case.subject_kind
        AND delegation.scope_id = workflow_case.subject_id
        AND delegation.scope_version = workflow_case.subject_version
      ))
      AND NOT EXISTS (
        SELECT 1 FROM system_delegation_procedure_scopes AS scope
        WHERE scope.delegation_id = delegation.id
          AND scope.procedure_key NOT IN (
            SELECT proposal.procedure_key FROM system_proposal_cases AS link
            JOIN system_proposals AS proposal ON proposal.id = link.proposal_id
            WHERE link.case_id = workflow_case.id
          )
      )
    )`
  }
}
