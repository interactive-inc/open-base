import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import type { SystemDecisionTaskView } from "@open-base/core/system/workflow/domain/values/system-decision-task-view.value"
import type { SystemAttestationView } from "@open-base/core/system/workflow/domain/values/system-attestation-view.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

type SystemProposalList = Readonly<{
  proposals: ReadonlyArray<SystemProposalView>
  total: number
}>

type SystemProposalQuery = Readonly<{
  findByNumber(number: number, version?: number): Promise<SystemProposalView | null | Error>
  list(
    input: Readonly<{
      creatorAccountIds: ReadonlyArray<AccountId> | null
      actorAccountId: AccountId | null
      statuses: ReadonlyArray<SystemProposalView["status"]> | null
      procedureKey: string | null
      createdFrom: Date | null
      createdTo: Date | null
      includeCancelled: boolean
      sort: "created_at_asc" | "created_at_desc"
      limit: number
      offset: number
      at: Date
    }>,
  ): Promise<SystemProposalList | Error>
  listAttestations(caseId: string): Promise<ReadonlyArray<SystemAttestationView> | Error>
  listTasks(caseId: string): Promise<ReadonlyArray<SystemDecisionTaskView> | Error>
  listTaskCandidateAccountIds(
    input: Readonly<{
      caseId: string
      taskKey: string
      round: number
      at: Date
    }>,
  ): Promise<ReadonlyArray<AccountId> | Error>
  /** 委任を受けた本人がこのTaskの判断から除外されていれば、委任は見つからないものとして扱う。 */
  findDelegation(
    input: Readonly<{
      caseId: string
      taskKey: string
      round: number
      actorAccountId: AccountId
      candidateAccountIds: ReadonlyArray<AccountId>
      delegationId?: string
      at: Date
    }>,
  ): Promise<Readonly<{ id: string; representedAccountId: AccountId }> | null | Error>
}>

type ProposalRow = Readonly<{
  number: number
  proposal_id: string
  supersedes_proposal_id: string | null
  series_id: string
  version: number
  procedure_key: string
  procedure_revision: number
  procedure_number: number
  title: string
  category: string
  description: string | null
  input_schema_json: string
  decision_policy_json: string
  completion_operation_key: string | null
  body_json: string
  digest: string
  created_by_account_id: string
  created_at: number
  case_id: string
  subject_context: string
  status: SystemProposalView["status"]
  updated_at: number
  current_task_key: string | null
  current_task_round: number | null
  current_task_opened_at: number | null
  current_task_due_at: number | null
  last_task_key: string
  last_task_round: number
  last_task_outcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
}>

type AttestationRow = Readonly<{
  id: string
  task_key: string
  round: number
  actor_account_id: string
  represented_account_id: string
  delegation_id: string | null
  action: "approve" | "reject" | "return"
  comment: string | null
  decided_at: number
}>

const proposalSelect = sql`SELECT
  number.number,
  proposal.id AS proposal_id,
  proposal.supersedes_proposal_id,
  proposal.series_id,
  proposal.version,
  proposal.procedure_key,
  proposal.procedure_revision,
  procedure_number.number AS procedure_number,
  revision.title,
  revision.category,
  revision.description,
  revision.input_schema_json,
  revision.decision_policy_json,
  revision.completion_operation_key,
  proposal.body_json,
  proposal.digest,
  proposal.created_by_account_id,
  proposal.created_at,
  workflow_case.id AS case_id,
  workflow_case.subject_context,
  workflow_case.status,
  workflow_case.updated_at,
  current_task.task_key AS current_task_key,
  current_task.round AS current_task_round,
  current_task.opened_at AS current_task_opened_at,
  current_task.due_at AS current_task_due_at,
  (
    SELECT latest_task.task_key FROM system_decision_tasks AS latest_task
    WHERE latest_task.case_id = workflow_case.id
    ORDER BY latest_task.opened_at DESC, latest_task.rowid DESC LIMIT 1
  ) AS last_task_key,
  (
    SELECT latest_task.round FROM system_decision_tasks AS latest_task
    WHERE latest_task.case_id = workflow_case.id
    ORDER BY latest_task.opened_at DESC, latest_task.rowid DESC LIMIT 1
  ) AS last_task_round,
  coalesce((
    SELECT latest_task.outcome FROM system_decision_tasks AS latest_task
    WHERE latest_task.case_id = workflow_case.id
    ORDER BY latest_task.opened_at DESC, latest_task.rowid DESC LIMIT 1
  ), 'pending') AS last_task_outcome
FROM system_proposal_numbers AS number
JOIN system_proposals AS proposal ON proposal.series_id = number.series_id
JOIN system_procedure_definition_revisions AS revision
  ON revision.procedure_key = proposal.procedure_key
 AND revision.revision = proposal.procedure_revision
JOIN system_procedure_numbers AS procedure_number
  ON procedure_number.procedure_key = proposal.procedure_key
JOIN system_proposal_cases AS proposal_case ON proposal_case.proposal_id = proposal.id
JOIN system_cases AS workflow_case ON workflow_case.id = proposal_case.case_id
LEFT JOIN system_decision_tasks AS current_task
  ON current_task.case_id = workflow_case.id AND current_task.outcome IS NULL`
type OperationOptions = Readonly<{
  visibleCompletionOperationKeys?: ReadonlyArray<string | null>
  visibleSubjectContexts?: ReadonlyArray<string>
}>

/** Systemの判断正本だけを読み、Company表示や業務意味を組み立てないquery adapter。 */
export class SystemProposals {
  constructor(private readonly c: Context) {}

  withVisibility(options: OperationOptions) {
    return Object.freeze({
      findBySeriesVersion: this.findBySeriesVersion.bind(this, options),
      findByNumber: this.findByNumber.bind(this, options),
      list: this.list.bind(this, options),
      listAttestations: this.listAttestations.bind(this),
      listTasks: this.listTasks.bind(this),
      findDelegation: this.findDelegation.bind(this),
      listTaskCandidateAccountIds: this.listTaskCandidateAccountIds.bind(this),
    })
  }

  /** 再送された依頼を申請者・series・版で照合し、別の版や別の申請者へ置き換えない。 */
  async findBySeriesVersion(
    options: OperationOptions,
    input: Readonly<{
      seriesId: string
      version: number
      creatorAccountId: AccountId
    }>,
  ): Promise<SystemProposalView | null | Error> {
    if (
      input.seriesId.trim().length === 0 ||
      !Number.isSafeInteger(input.version) ||
      input.version <= 0
    ) {
      return new Error("invalid System proposal series or version")
    }

    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`${proposalSelect}
         WHERE proposal.series_id = ${input.seriesId} AND proposal.version = ${input.version}
           AND proposal.created_by_account_id = ${input.creatorAccountId}`,
      ).first<ProposalRow>()

      if (row === null) {
        return null
      }

      if (
        options.visibleSubjectContexts !== undefined &&
        !options.visibleSubjectContexts.includes(row.subject_context)
      ) {
        return null
      }

      if (
        options.visibleCompletionOperationKeys !== undefined &&
        !options.visibleCompletionOperationKeys.includes(row.completion_operation_key)
      ) {
        return null
      }

      return this.restoreProposal(row)
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to load System proposal version", { cause })
    }
  }

  async findByNumber(
    options: OperationOptions,
    number: number,
    version?: number,
  ): Promise<SystemProposalView | null | Error> {
    if (
      !Number.isSafeInteger(number) ||
      number <= 0 ||
      (version !== undefined && (!Number.isSafeInteger(version) || version <= 0))
    ) {
      return new Error("invalid System proposal number or version")
    }

    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`${proposalSelect}
         WHERE number.number = ${number}
           AND proposal.version = coalesce(${version ?? null}, (
             SELECT max(latest.version)
             FROM system_proposals AS latest
             WHERE latest.series_id = proposal.series_id
           ))`,
      ).first<ProposalRow>()

      return row === null ||
        (options.visibleSubjectContexts !== undefined &&
          !options.visibleSubjectContexts.includes(row.subject_context)) ||
        (options.visibleCompletionOperationKeys !== undefined &&
          !options.visibleCompletionOperationKeys.includes(row.completion_operation_key))
        ? null
        : this.restoreProposal(row)
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to load system proposal", { cause })
    }
  }

  async list(
    options: OperationOptions,
    input: Parameters<SystemProposalQuery["list"]>[0],
  ): Promise<SystemProposalList | Error> {
    try {
      const conditions: SQL[] = [
        sql`proposal.version = (
           SELECT max(latest.version)
           FROM system_proposals AS latest
           WHERE latest.series_id = proposal.series_id
         )`,
      ]

      if (options.visibleSubjectContexts !== undefined) {
        if (options.visibleSubjectContexts.length === 0) {
          return { proposals: [], total: 0 }
        }

        conditions.push(
          sql`workflow_case.subject_context IN (SELECT value FROM json_each(${JSON.stringify(options.visibleSubjectContexts)}))`,
        )
      }

      if (options.visibleCompletionOperationKeys !== undefined) {
        const keys = options.visibleCompletionOperationKeys

        if (keys.length === 0) {
          return { proposals: [], total: 0 }
        }

        const nonNull = keys.filter((key) => key !== null)
        const terms: SQL[] = []

        if (keys.includes(null)) {
          terms.push(sql`revision.completion_operation_key IS NULL`)
        }

        if (nonNull.length > 0) {
          terms.push(
            sql`revision.completion_operation_key IN (SELECT value FROM json_each(${JSON.stringify(nonNull)}))`,
          )
        }

        conditions.push(sql`(${sql.join(terms, sql` OR `)})`)
      }

      if (input.creatorAccountIds !== null) {
        if (input.creatorAccountIds.length === 0) {
          return { proposals: [], total: 0 }
        }

        conditions.push(
          sql`proposal.created_by_account_id IN (SELECT value FROM json_each(${JSON.stringify(input.creatorAccountIds)}))`,
        )
      }

      if (input.actorAccountId !== null) {
        const actor = input.actorAccountId
        const at = input.at.getTime()

        conditions.push(sql`EXISTS (
          SELECT 1
          FROM system_decision_tasks AS inbox_task
          JOIN system_decision_task_candidates AS candidate
            ON candidate.case_id = inbox_task.case_id
           AND candidate.task_key = inbox_task.task_key
           AND candidate.round = inbox_task.round
          WHERE inbox_task.case_id = workflow_case.id
            AND inbox_task.outcome IS NULL
            AND (candidate.eligible_from IS NULL OR candidate.eligible_from <= ${at})
            AND (
              candidate.candidate_account_id = ${actor}
              OR EXISTS (
                SELECT 1 FROM system_delegations AS delegation
                WHERE delegation.delegator_account_id = candidate.candidate_account_id
                  AND delegation.delegate_account_id = ${actor}
                  AND delegation.starts_at <= ${at}
                  AND delegation.ends_at > ${at}
                  AND (delegation.revoked_at IS NULL OR delegation.revoked_at > ${at})
                  AND (
                    NOT EXISTS (
                      SELECT 1 FROM system_delegation_procedure_scopes
                      WHERE delegation_id = delegation.id
                    )
                    OR EXISTS (
                      SELECT 1 FROM system_delegation_procedure_scopes
                      WHERE delegation_id = delegation.id
                        AND procedure_key = proposal.procedure_key
                    )
                  )
                  AND (
                    delegation.scope_context IS NULL
                    OR (
                      delegation.scope_context = workflow_case.subject_context
                      AND delegation.scope_kind = workflow_case.subject_kind
                      AND delegation.scope_id = workflow_case.subject_id
                      AND delegation.scope_version = workflow_case.subject_version
                    )
                  )
              )
            )
        )`)
      }

      if (input.statuses !== null) {
        if (input.statuses.length === 0) {
          return { proposals: [], total: 0 }
        }

        conditions.push(
          sql`workflow_case.status IN (SELECT value FROM json_each(${JSON.stringify(input.statuses)}))`,
        )
      }

      if (input.procedureKey !== null) {
        conditions.push(sql`proposal.procedure_key = ${input.procedureKey}`)
      }

      if (input.createdFrom !== null) {
        conditions.push(sql`proposal.created_at >= ${input.createdFrom.getTime()}`)
      }

      if (input.createdTo !== null) {
        conditions.push(sql`proposal.created_at <= ${input.createdTo.getTime()}`)
      }

      if (!input.includeCancelled) {
        conditions.push(sql`workflow_case.status <> 'cancelled'`)
      }

      const where = sql.join(conditions, sql` AND `)

      const totalRow = await toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total FROM (${proposalSelect} WHERE ${where})`,
      ).first<number>("total")

      // 並び順は二択の固定語だけを埋め込む。
      const direction = sql.raw(input.sort === "created_at_asc" ? "ASC" : "DESC")

      const rows = await toD1Statement(
        this.c.env.DB,
        sql`${proposalSelect}
         WHERE ${where}
         ORDER BY proposal.created_at ${direction}, number.number ${direction}
         LIMIT ${input.limit} OFFSET ${input.offset}`,
      ).all<ProposalRow>()

      const proposals: SystemProposalView[] = []

      for (const row of rows.results) {
        const proposal = this.restoreProposal(row)

        if (proposal instanceof Error) {
          return proposal
        }

        proposals.push(proposal)
      }

      return { proposals, total: totalRow ?? 0 }
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list system proposals", { cause })
    }
  }

  async listAttestations(caseId: string): Promise<ReadonlyArray<SystemAttestationView> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, task_key, round, actor_account_id, represented_account_id,
                delegation_id, action, comment, decided_at
         FROM system_human_attestations
         WHERE case_id = ${caseId}
         ORDER BY decided_at, id`,
      ).all<AttestationRow>()

      const attestations: SystemAttestationView[] = []

      for (const row of rows.results) {
        const actorAccountId = zAccountId.safeParse(row.actor_account_id)
        const representedAccountId = zAccountId.safeParse(row.represented_account_id)

        if (!actorAccountId.success || !representedAccountId.success) {
          return new Error("system attestation contains an invalid AccountEntity ID")
        }

        attestations.push({
          id: row.id,
          taskKey: row.task_key,
          round: row.round,
          actorAccountId: actorAccountId.data,
          representedAccountId: representedAccountId.data,
          delegationId: row.delegation_id,
          action: row.action,
          comment: row.comment,
          decidedAt: new Date(row.decided_at),
        })
      }

      return attestations
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list system attestations", { cause })
    }
  }

  async listTasks(caseId: string): Promise<ReadonlyArray<SystemDecisionTaskView> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT task_key, round, required_approvals, required_participants,
                negative_decision_rule, delegation_policy, return_policy, opened_at, due_at,
                coalesce(outcome, 'pending') AS outcome, closed_at
         FROM system_decision_tasks
         WHERE case_id = ${caseId}
         ORDER BY opened_at, round, task_key`,
      ).all<{
        task_key: string
        round: number
        required_approvals: number
        required_participants: number
        negative_decision_rule: "any-reject" | "approval-impossible"
        delegation_policy: "allowed" | "forbidden"
        return_policy: "allowed" | "forbidden"
        opened_at: number
        due_at: number | null
        outcome: "pending" | "approved" | "rejected" | "returned" | "cancelled"
        closed_at: number | null
      }>()

      return rows.results.map((row) => ({
        key: row.task_key,
        round: row.round,
        requiredApprovals: row.required_approvals,
        requiredParticipants: row.required_participants,
        negativeDecisionRule: row.negative_decision_rule,
        delegationPolicy: row.delegation_policy,
        returnPolicy: row.return_policy,
        openedAt: new Date(row.opened_at),
        dueAt: row.due_at === null ? null : new Date(row.due_at),
        outcome: row.outcome,
        closedAt: row.closed_at === null ? null : new Date(row.closed_at),
      }))
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list System decision tasks", { cause })
    }
  }

  async findDelegation(input: Parameters<SystemProposalQuery["findDelegation"]>[0]): Promise<
    | Readonly<{
        id: string
        representedAccountId: ReturnType<typeof zAccountId.parse>
      }>
    | null
    | Error
  > {
    if (input.candidateAccountIds.length === 0) {
      return null
    }

    try {
      // 候補は最大 100 人なので、1 人 1 引数にすると D1 の 100 引数の上限を超える。
      // 候補を 1 つの JSON 引数で渡し、人数にかかわらず引数を 10〜11 個に保つ。
      const exactDelegation =
        input.delegationId === undefined ? sql`` : sql`AND delegation.id = ${input.delegationId}`

      const at = input.at.getTime()

      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT delegation.id, delegation.delegator_account_id
         FROM system_delegations AS delegation
         JOIN system_cases AS workflow_case ON workflow_case.id = ${input.caseId}
         WHERE delegation.delegate_account_id = ${input.actorAccountId}
           ${exactDelegation}
           AND delegation.starts_at <= ${at}
           AND delegation.ends_at > ${at}
           AND (delegation.revoked_at IS NULL OR delegation.revoked_at > ${at})
           AND delegation.delegator_account_id IN (SELECT value FROM json_each(${JSON.stringify(input.candidateAccountIds)}))
           AND NOT EXISTS (
             SELECT 1 FROM system_decision_task_exclusions
             WHERE case_id = ${input.caseId}
               AND task_key = ${input.taskKey}
               AND round = ${input.round}
               AND excluded_account_id = ${input.actorAccountId}
           )
           AND (
             NOT EXISTS (
               SELECT 1 FROM system_delegation_procedure_scopes
               WHERE delegation_id = delegation.id
             )
             OR EXISTS (
               SELECT 1
               FROM system_delegation_procedure_scopes AS procedure_scope
               JOIN system_proposal_cases AS proposal_case
                 ON proposal_case.case_id = workflow_case.id
               JOIN system_proposals AS proposal ON proposal.id = proposal_case.proposal_id
               WHERE procedure_scope.delegation_id = delegation.id
                 AND procedure_scope.procedure_key = proposal.procedure_key
             )
           )
           AND (
             delegation.scope_context IS NULL
             OR (
               delegation.scope_context = workflow_case.subject_context
               AND delegation.scope_kind = workflow_case.subject_kind
               AND delegation.scope_id = workflow_case.subject_id
               AND delegation.scope_version = workflow_case.subject_version
             )
           )
         ORDER BY delegation.starts_at DESC, delegation.id
         LIMIT 1`,
      ).first<{ id: string; delegator_account_id: string }>()

      if (row === null) {
        return null
      }

      const representedAccountId = zAccountId.safeParse(row.delegator_account_id)

      return representedAccountId.success
        ? { id: row.id, representedAccountId: representedAccountId.data }
        : new Error("delegation contains an invalid AccountEntity ID")
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to resolve System delegation", { cause })
    }
  }

  async listTaskCandidateAccountIds(
    input: Parameters<SystemProposalQuery["listTaskCandidateAccountIds"]>[0],
  ): Promise<ReadonlyArray<ReturnType<typeof zAccountId.parse>> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT candidate_account_id
         FROM system_decision_task_candidates
         WHERE case_id = ${input.caseId} AND task_key = ${input.taskKey} AND round = ${input.round}
           AND (eligible_from IS NULL OR eligible_from <= ${input.at.getTime()})
         ORDER BY candidate_account_id`,
      ).all<{ candidate_account_id: string }>()

      const accountIds: ReturnType<typeof zAccountId.parse>[] = []

      for (const row of rows.results) {
        const accountId = zAccountId.safeParse(row.candidate_account_id)

        if (!accountId.success) {
          return new Error("candidate contains an invalid AccountEntity ID")
        }

        accountIds.push(accountId.data)
      }

      return accountIds
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to list System task candidates", { cause })
    }
  }

  private restoreProposal(row: ProposalRow): SystemProposalView | Error {
    const createdByAccountId = zAccountId.safeParse(row.created_by_account_id)

    if (!createdByAccountId.success || !ProposalDigestValue.isValid(row.digest)) {
      return new Error("system proposal contains invalid identity data")
    }

    return {
      number: row.number,
      proposalId: row.proposal_id,
      supersedesProposalId: row.supersedes_proposal_id,
      seriesId: row.series_id,
      version: row.version,
      procedureKey: row.procedure_key,
      procedureRevision: row.procedure_revision,
      procedureNumber: row.procedure_number,
      title: row.title,
      category: row.category,
      description: row.description,
      inputSchemaJson: row.input_schema_json,
      decisionPolicyJson: row.decision_policy_json,
      completionOperationKey: row.completion_operation_key,
      bodyJson: row.body_json,
      digest: row.digest,
      createdByAccountId: createdByAccountId.data,
      createdAt: new Date(row.created_at),
      caseId: row.case_id,
      status: row.status,
      updatedAt: new Date(row.updated_at),
      currentTaskKey: row.current_task_key,
      currentTaskRound: row.current_task_round,
      currentTaskOpenedAt:
        row.current_task_opened_at === null ? null : new Date(row.current_task_opened_at),
      currentTaskDueAt: row.current_task_due_at === null ? null : new Date(row.current_task_due_at),
      lastTaskKey: row.last_task_key,
      lastTaskRound: row.last_task_round,
      lastTaskOutcome: row.last_task_outcome,
    }
  }
}
