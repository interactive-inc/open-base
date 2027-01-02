import { EffectiveDelegationSql } from "@open-base/core/approval/workflow/interface/queries/effective-delegation-sql"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  actorAccountId: string
  at: Date
  /** 決まった段階を見せるときは、読んだ後の付け替えや次の段階への移行も確かめる。 */
  expectedTask: Readonly<{ key: string; round: number }> | null
}>

/**
 * 判断待ちの一覧、申請の詳細、証憑で共用する条件。案件は system_cases AS workflow_case として読む。
 * 代理は今の候補から直接任された一人に限る。代理で判断すると本人と代理の両方がこの段階の判断を終える。
 */
export class PendingDecisionSql {
  execute(props: Props): SQL {
    return this.condition(
      props,
      sql`(
      represented.account_id = acting.account_id
      OR (task.delegation_policy = 'allowed' AND EXISTS (
        SELECT 1 FROM system_delegations AS delegation
        WHERE delegation.delegator_account_id = represented.account_id
          AND delegation.delegate_account_id = acting.account_id
          AND delegation.revoked_at IS NULL
          AND ${new EffectiveDelegationSql().execute({ at: props.at })}
      ))
    )`,
    )
  }

  /** 新しく任せるときは、任せる人が候補本人で、この段階で代理を認めていることを確かめる。 */
  forNewDelegation(
    props: Readonly<{
      delegatorAccountId: string
      delegateAccountId: string
      at: Date
      expectedTask: Props["expectedTask"]
    }>,
  ): SQL {
    return this.condition(
      { actorAccountId: props.delegateAccountId, at: props.at, expectedTask: props.expectedTask },
      sql`(task.delegation_policy = 'allowed' AND represented.account_id = ${props.delegatorAccountId}
        AND represented.account_id <> acting.account_id)`,
    )
  }

  private condition(props: Props, representation: SQL): SQL {
    const expected =
      props.expectedTask === null
        ? sql``
        : sql`AND task.task_key = ${props.expectedTask.key} AND task.round = ${props.expectedTask.round}`

    return sql`EXISTS (
      SELECT 1 FROM system_decision_tasks AS task
      JOIN system_decision_task_candidates AS candidate
        ON candidate.case_id = task.case_id AND candidate.task_key = task.task_key AND candidate.round = task.round
      JOIN system_active_accounts AS acting
        ON acting.account_id = ${props.actorAccountId} AND acting.kind = 'human' AND acting.created_at <= ${props.at.getTime()}
      JOIN system_active_accounts AS represented
        ON represented.account_id = candidate.candidate_account_id
       AND represented.kind = 'human' AND represented.created_at <= ${props.at.getTime()}
      WHERE task.case_id = workflow_case.id AND workflow_case.status = 'pending'
        AND task.outcome IS NULL AND task.opened_at <= ${props.at.getTime()}
        ${expected}
        AND (candidate.eligible_from IS NULL OR candidate.eligible_from <= ${props.at.getTime()})
        AND ${representation}
        AND NOT EXISTS (
          SELECT 1 FROM system_decision_task_exclusions AS exclusion
          WHERE exclusion.case_id = task.case_id AND exclusion.task_key = task.task_key AND exclusion.round = task.round
            AND exclusion.excluded_account_id IN (acting.account_id, represented.account_id)
        )
        AND NOT EXISTS (
          SELECT 1 FROM system_human_attestations AS vote
          WHERE vote.case_id = task.case_id AND vote.task_key = task.task_key AND vote.round = task.round
            AND (
              vote.actor_account_id IN (acting.account_id, represented.account_id)
              OR vote.represented_account_id IN (acting.account_id, represented.account_id)
            )
        )
    )`
  }
}
