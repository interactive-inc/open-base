import type { SystemDecisionTaskView } from "@open-base/core/system/workflow/domain/values/system-decision-task-view.value"
import type { SystemAttestationView } from "@open-base/core/system/workflow/domain/values/system-attestation-view.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"

/** 証言と候補は追記専用。可変のAccountと委任を実行まで固定する。 */

/** 実行時点でも有効な人の証言と、同じbatchで検査するガードを返す。 */
export class RevalidateSystemExecutionAttestations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(input: Readonly<{ caseId: string; executedAt: Date }>): Promise<
    | Readonly<{
        tasks: ReadonlyArray<SystemDecisionTaskView>
        attestations: ReadonlyArray<SystemAttestationView>
        guard: D1PreparedStatement
      }>
    | Error
  > {
    if (!Number.isSafeInteger(input.executedAt.getTime())) {
      return new Error("invalid execution time")
    }

    try {
      const database = this.c.env.DB

      const snapshot = await toD1Statement(
        database,
        RevalidateSystemExecutionAttestations.snapshotSql(input.caseId),
      ).first<string>("snapshot")

      if (snapshot === null) {
        return new Error("execution evidence snapshot is missing")
      }

      const query = new SystemProposals(this.c)
      const tasks = await query.listTasks(input.caseId)

      if (tasks instanceof Error) {
        return tasks
      }

      const attestations = await query.listAttestations(input.caseId)

      if (attestations instanceof Error) {
        return attestations
      }

      const valid = await toD1Statement(
        database,
        sql`SELECT attestation.id
        FROM system_human_attestations AS attestation
        JOIN system_active_accounts AS actor ON actor.account_id = attestation.actor_account_id
        JOIN system_active_accounts AS represented ON represented.account_id = attestation.represented_account_id
        JOIN system_cases AS workflow_case ON workflow_case.id = attestation.case_id
        WHERE attestation.case_id = ${input.caseId} AND attestation.decided_at <= ${input.executedAt.getTime()}
          AND actor.kind = 'human' AND represented.kind = 'human'
          AND actor.created_at <= attestation.decided_at AND represented.created_at <= attestation.decided_at
          AND (
            (attestation.actor_account_id = attestation.represented_account_id AND attestation.delegation_id IS NULL)
            OR EXISTS (
              SELECT 1 FROM system_delegations AS delegation
              WHERE delegation.id = attestation.delegation_id
                AND delegation.delegator_account_id = attestation.represented_account_id
                AND delegation.delegate_account_id = attestation.actor_account_id
                AND delegation.starts_at <= ${input.executedAt.getTime()} AND delegation.ends_at > ${input.executedAt.getTime()}
                AND (delegation.revoked_at IS NULL OR delegation.revoked_at > ${input.executedAt.getTime()})
                AND (delegation.scope_context IS NULL OR (
                  delegation.scope_context = workflow_case.subject_context
                  AND delegation.scope_kind = workflow_case.subject_kind
                  AND delegation.scope_id = workflow_case.subject_id
                  AND delegation.scope_version = workflow_case.subject_version
                ))
                AND (NOT EXISTS (
                  SELECT 1 FROM system_delegation_procedure_scopes WHERE delegation_id = delegation.id
                ) OR EXISTS (
                  SELECT 1 FROM system_delegation_procedure_scopes AS scope
                  JOIN system_proposal_cases AS association ON association.case_id = workflow_case.id
                  JOIN system_proposals AS proposal ON proposal.id = association.proposal_id
                  WHERE scope.delegation_id = delegation.id AND scope.procedure_key = proposal.procedure_key
                ))
            )
          )`,
      ).all<{ id: string }>()

      if (!valid.success) {
        return new Error("failed to read execution witnesses")
      }

      const validIds = new Set(valid.results.map((row) => row.id))

      return {
        tasks,
        attestations: attestations.filter((attestation) => validIds.has(attestation.id)),
        guard: toD1Statement(
          database,
          sql`SELECT CASE WHEN snapshot = ${snapshot} THEN 1 ELSE json_extract('', '$') END AS ok
          FROM (${RevalidateSystemExecutionAttestations.snapshotSql(input.caseId)})`,
        ),
      }
    } catch (cause) {
      return new Error("failed to revalidate execution attestations", { cause })
    }
  }

  private static snapshotSql(caseId: string): SQL {
    return sql`SELECT json_array(
  (SELECT json_array(status, updated_at) FROM system_cases WHERE id = ${caseId}),
  (SELECT json_group_array(json_array(account_id, kind, created_at)) FROM (
    SELECT * FROM system_active_accounts WHERE account_id IN (
      SELECT actor_account_id FROM system_human_attestations WHERE case_id = ${caseId}
      UNION SELECT represented_account_id FROM system_human_attestations WHERE case_id = ${caseId}
    ) ORDER BY account_id
  )),
  (SELECT json_group_array(json_array(id, revoked_at)) FROM (
    SELECT id, revoked_at FROM system_delegations WHERE id IN (
      SELECT delegation_id FROM system_human_attestations WHERE case_id = ${caseId}
    ) ORDER BY id
  )),
  (SELECT json_group_array(json_array(delegation_id, procedure_key)) FROM (
    SELECT delegation_id, procedure_key FROM system_delegation_procedure_scopes
    WHERE delegation_id IN (
      SELECT delegation_id FROM system_human_attestations WHERE case_id = ${caseId}
    ) ORDER BY delegation_id, procedure_key
  ))
) AS snapshot`
  }
}
