import { describe, expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ConflictError } from "@open-base/core/lib/errors"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { PrepareWorkflowDecision } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-decision"
import { PrepareWorkflowExecution } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-execution"
import { PrepareWorkflowGrant } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-grant"
import { PrepareWorkflowReassignment } from "@open-base/core/approval/workflow/interface/operations/prepare-workflow-reassignment"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { AuthorizeSubmissionDecider } from "@open-base/core/approval/workflow/interface/queries/authorize-submission-decider"
import { FindWorkflowCase } from "@open-base/core/approval/workflow/interface/queries/find-workflow-case"
import { ReadSystemWorkflowReferences } from "@open-base/core/approval/workflow/interface/queries/read-system-workflow-references"
import { RevalidateSystemExecutionAttestations } from "@open-base/core/approval/workflow/interface/queries/revalidate-system-execution-attestations"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { openSystemAccess } from "@tests/system/open-system-access.test-support"
import { testDerivedId } from "@tests/system/system-test-id.test-support"

const creator = new AccountIdValue({ value: "3d1063a4-6a8f-4d72-af2a-90c6e9594c0e" }).value
const reviewer = new AccountIdValue({ value: "e8bd8dd1-e8a4-4bea-8588-11cca10715ea" }).value
const second = new AccountIdValue({ value: "af28da7a-a120-4992-a8e2-992c936d18f1" }).value
const third = new AccountIdValue({ value: "97d4c99b-22e3-4895-a7c9-255873cd66da" }).value
const suspended = new AccountIdValue({ value: "010e8026-ab0b-43dd-a71c-25b5324c608f" }).value

async function createFixture() {
  const database = await createLocalD1Database()
  await database.batch(
    [creator, reviewer, second, third, suspended].flatMap((accountId) => [
      database
        .prepare(
          `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           VALUES (?1, ?2, 0, 100, 100)`,
        )
        .bind(accountId, accountId === suspended ? "suspended" : "active"),
      database
        .prepare(
          `INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES (?1, ?2, 'human', ?2, NULL, 1, 100, 100)`,
        )
        .bind(testDerivedId("principal", accountId), accountId),
    ]),
  )
  await execSql(
    database,
    `INSERT INTO system_procedure_definitions (key, current_revision, status, created_at, updated_at)
       VALUES ('change', 1, 'active', 100, 100);
     INSERT INTO system_procedure_definition_revisions
       (procedure_key, revision, title, category, input_schema_json, decision_policy_json, created_by_account_id, created_at)
       VALUES ('change', 1, 'Change', 'operation', '{}', '{}', '${creator}', 100);`,
  )
  const context = createContext(database)
  const driver = createWorkflowDriver(context)

  const start = async (
    props: Readonly<{ task?: Partial<ResolvedDecisionTask>; body?: unknown }> = {},
  ) => {
    const started = await driver.start(submission(props.body ?? { reason: "safe" }, props.task))
    if (started instanceof Error) {
      throw started
    }
    return started
  }

  const decide = (
    caseId: string,
    props: Partial<Omit<Parameters<typeof driver.decide>[0], "caseId">> = {},
  ) =>
    driver.decide({
      caseId,
      taskKey: "review",
      round: 1,
      actorAccountId: reviewer,
      representedAccountId: props.actorAccountId ?? reviewer,
      delegationId: null,
      action: "approve",
      comment: null,
      decidedAt: new Date(210),
      nextTask: null,
      ...props,
    })

  const total = (table: string) =>
    database.prepare(`SELECT count(*) AS total FROM ${table}`).first<number>("total")

  return { database, context, ...driver, submit: driver.start, start, decide, total }
}

function submission(body: unknown, task: Partial<ResolvedDecisionTask> = {}, at = new Date(200)) {
  return {
    procedureKey: "change",
    procedureRevision: 1,
    body,
    createdByAccountId: creator,
    createdAt: at,
    firstTask: decisionTask("review", [reviewer], at, task),
  }
}

function decisionTask(
  key: string,
  accountIds: ReadonlyArray<AccountIdValue["value"]>,
  at: Date,
  patch: Partial<ResolvedDecisionTask> = {},
): ResolvedDecisionTask {
  return {
    key,
    requiredApprovals: 1,
    openedAt: at,
    dueAt: null,
    candidates: accountIds.map((accountId) => ({
      accountId,
      source: "primary",
      evidenceContext: "authority",
      evidenceKind: "qualification",
      evidenceId: `evidence-${accountId}`,
      evidenceVersion: "1",
      eligibilityDigest: null,
      eligibleFrom: null,
      resolvedAt: at,
    })),
    excludedAccountIds: [],
    ...patch,
  }
}

const candidatesOf = (...accountIds: ReadonlyArray<AccountIdValue["value"]>) =>
  decisionTask("review", accountIds, new Date(200)).candidates

/** 人として確認できない状態にする。 */
async function breakPrincipal(database: D1Database, accountId: string, kind: string) {
  await execSql(
    database,
    kind === "missing"
      ? `DELETE FROM system_principals WHERE account_id = '${accountId}'`
      : kind === "future"
        ? `UPDATE system_principals SET created_at = 220, updated_at = 220, revision = revision + 1 WHERE account_id = '${accountId}'`
        : `UPDATE system_principals SET kind = 'agent', revision = revision + 1 WHERE account_id = '${accountId}'`,
  )
}

async function insertDelegation(
  database: D1Database,
  id: string,
  delegate: string,
  startsAt = 100,
) {
  await database
    .prepare(
      `INSERT INTO system_delegations
         (id, delegator_account_id, delegate_account_id, starts_at, ends_at, created_at)
       VALUES (?1, ?2, ?3, ?4, 500, ?4)`,
    )
    .bind(id, reviewer, delegate, startsAt)
    .run()
}

const errorOf = (work: Promise<unknown>) =>
  work.then(
    () => null,
    (cause: unknown) => cause,
  )

describe("人の判断だけを受け付ける", () => {
  test.each(
    ["candidate", "actor", "represented"].flatMap((phase) =>
      ["valid", "missing", "future", "machine"].map((kind) => [phase, kind] as const),
    ),
  )("DBも候補・本人判断・代理判断のPrincipalを必須にする: %s %s", async (phase, kind) => {
    const f = await createFixture()
    const { workflowCase, proposal } = await f.start()
    const delegationId = "45957f75-2fc1-4f5d-8b9f-c17706538f58"
    await insertDelegation(f.database, delegationId, second)
    if (kind !== "valid") {
      await breakPrincipal(f.database, phase === "candidate" ? second : reviewer, kind)
    }
    const statement =
      phase === "candidate"
        ? f.database
            .prepare(
              `INSERT INTO system_decision_task_candidates
                 (case_id, task_key, round, candidate_account_id, source, evidence_context,
                  evidence_kind, evidence_id, evidence_version, eligible_from, resolved_at)
               VALUES (?1, 'review', 1, ?2, 'primary', 'authority', 'qualification', 'evidence:2', '1', NULL, 200)`,
            )
            .bind(workflowCase.id, second)
        : f.database
            .prepare(
              `INSERT INTO system_human_attestations
                 (id, case_id, task_key, round, actor_account_id, represented_account_id, delegation_id,
                  action, proposal_digest, comment, decided_at)
               VALUES ('3bdf36d5-3d86-4a41-870f-dd6685aecee4', ?1, 'review', 1, ?2, ?3, ?4, 'approve', ?5, NULL, 210)`,
            )
            .bind(
              workflowCase.id,
              phase === "represented" ? second : reviewer,
              reviewer,
              phase === "represented" ? delegationId : null,
              proposal.digest,
            )
    const failure = await errorOf(statement.run())
    if (kind === "valid") {
      expect(failure).toBeNull()
    } else {
      expect(String(failure)).toContain(
        phase === "candidate"
          ? "system_decision_candidate_requires_human"
          : "system_attestation_requires_human",
      )
    }
  })

  test.each(["machine", "missing", "future", "suspended"])(
    "人と確認できない候補では、提案も段階も保存しない: %s",
    async (kind) => {
      const f = await createFixture()
      if (kind !== "suspended") {
        await breakPrincipal(f.database, reviewer, kind)
      }
      const result = await f.submit(
        submission({}, { candidates: candidatesOf(kind === "suspended" ? suspended : reviewer) }),
      )
      expect(result).toBeInstanceOf(ConflictError)
      expect(result).toMatchObject({ code: "workflow_account_unavailable" })
      expect(await f.total("system_proposals")).toBe(0)
    },
  )

  test.each(["machine", "missing", "future"])(
    "人と確認できない判断者と次段階の候補では、現在の段階の判断も保存しない: %s",
    async (kind) => {
      for (const accountId of [reviewer, third]) {
        const f = await createFixture()
        const { workflowCase } = await f.start()
        await breakPrincipal(f.database, accountId, kind)
        expect(
          await f.decide(workflowCase.id, {
            nextTask: decisionTask("final-review", [third], new Date(210)),
          }),
        ).toMatchObject({ code: "workflow_account_unavailable" })
        expect(await f.total("system_human_attestations")).toBe(0)
        expect((await f.find(workflowCase.id)).pendingTask?.key).toBe("review")
      }
    },
  )

  test("段階から外した人は、候補の委任を受けても代理で判断できない", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start({ task: { excludedAccountIds: [second] } })
    const excluded = "5f0d8b9e-2a64-4c1b-9d7e-8a3c6f1e2b40"
    const allowed = "7a1e4c2d-9b38-4f60-8e5a-2d7c9b0f3a61"
    await insertDelegation(f.database, excluded, second)
    await insertDelegation(f.database, allowed, third)
    const findDelegation = (actorAccountId: AccountIdValue["value"]) =>
      new SystemProposals(f.context).withVisibility({}).findDelegation({
        caseId: workflowCase.id,
        taskKey: "review",
        round: 1,
        candidateAccountIds: [reviewer],
        at: new Date(210),
        actorAccountId,
      })
    expect(await findDelegation(second)).toBeNull()
    expect(await findDelegation(third)).toEqual({
      id: allowed,
      representedAccountId: reviewer,
      createdAt: new Date(100),
    })
    const decideAs = (actorAccountId: AccountIdValue["value"], delegationId: string) =>
      f.decide(workflowCase.id, { actorAccountId, representedAccountId: reviewer, delegationId })
    expect(await decideAs(second, excluded)).toMatchObject({ reason: "ineligible_decider" })
    expect(await f.total("system_human_attestations")).toBe(0)
    expect(await decideAs(third, allowed)).toEqual({
      caseStatus: "approved",
      taskOutcome: "approved",
    })
  })
})

test.each([
  "delegation",
  "account",
  "principal",
  "missing_actor",
  "missing_represented",
  "recreated_actor",
])("実行時の証言再検査は失効と確認後の競合を検出する: %s", async (change) => {
  const f = await createFixture()
  const { workflowCase } = await f.start()
  const delegationId = "31d1558e-cfb2-420b-8201-a3ba4e6b1f45"
  await insertDelegation(f.database, delegationId, second)
  expect(
    await f.decide(workflowCase.id, {
      actorAccountId: second,
      representedAccountId: reviewer,
      delegationId,
    }),
  ).toEqual({ caseStatus: "approved", taskOutcome: "approved" })
  const validator = new RevalidateSystemExecutionAttestations(f.context)
  const prepare = async (executedAt = new Date(300)) => {
    const prepared = await validator.prepare({ caseId: workflowCase.id, executedAt })
    if (prepared instanceof Error) {
      throw prepared
    }
    return prepared
  }
  const before = await prepare()
  expect(before.attestations).toHaveLength(1)
  await f.database.batch([before.guard])
  expect((await prepare(new Date(500))).attestations).toHaveLength(0)
  if (change === "delegation") {
    await execSql(f.database, "UPDATE system_delegations SET revoked_at = 250")
    // 実行の要求を受けた時刻が取り消しより前でも、先に確定した取り消しを優先する。
    expect((await prepare(new Date(240))).attestations).toHaveLength(0)
    await insertDelegation(f.database, "c888a1ba-ed0d-4b34-8db1-200238b076a0", second, 260)
  } else if (change === "account") {
    await execSql(
      f.database,
      `UPDATE system_accounts SET status = 'suspended', token_version = token_version + 1 WHERE id = '${reviewer}'`,
    )
  } else if (change === "principal") {
    await breakPrincipal(f.database, second, "machine")
  } else {
    await breakPrincipal(
      f.database,
      change === "missing_represented" ? reviewer : second,
      "missing",
    )
    if (change === "recreated_actor") {
      await execSql(
        f.database,
        `INSERT INTO system_principals (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES ('977d0e0a-4fa8-47ef-b5fe-b25f42a55c5a', '${second}', 'human', 'Replacement', NULL, 1, 250, 250)`,
      )
    }
  }
  expect(await errorOf(f.database.batch([before.guard]))).toBeInstanceOf(Error)
  expect((await prepare()).attestations).toHaveLength(0)
})

describe("段階と案件の進み方を保存する", () => {
  test("必要な人数の承認が集まると次の段階を開き、最後の段階で案件を承認にする", async () => {
    const f = await createFixture()
    const { number, workflowCase } = await f.start({
      task: { requiredApprovals: 2, candidates: candidatesOf(reviewer, second) },
    })
    expect(number).toBe(1)
    const nextTask = decisionTask("final-review", [third], new Date(220))
    expect(await f.decide(workflowCase.id, { nextTask })).toEqual({
      caseStatus: "pending",
      taskOutcome: "pending",
    })
    expect(await f.total("system_decision_tasks")).toBe(1)
    expect(
      await f.decide(workflowCase.id, {
        actorAccountId: second,
        comment: "reviewed",
        decidedAt: new Date(220),
        nextTask,
      }),
    ).toEqual({ caseStatus: "pending", taskOutcome: "approved" })
    expect(await f.total("system_decision_tasks")).toBe(2)
    expect(
      await f.decide(workflowCase.id, {
        taskKey: "final-review",
        actorAccountId: third,
        decidedAt: new Date(230),
      }),
    ).toEqual({ caseStatus: "approved", taskOutcome: "approved" })
    const saved = await f.find(workflowCase.id)
    expect(saved.status).toBe("approved")
    expect(saved.tasks.map((task) => [task.key, task.outcome])).toEqual([
      ["review", "approved"],
      ["final-review", "approved"],
    ])
  })

  test.each(
    [false, true].flatMap((hasNextTask) =>
      [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ].map((order) => ({ hasNextTask, order })),
    ),
  )(
    "合議は投票順によらず参加定足数で承認し、次段階を飛ばさない: %j",
    async ({ hasNextTask, order }) => {
      const f = await createFixture()
      const accountIds = [reviewer, second, third]
      const { workflowCase } = await f.start({
        task: {
          requiredApprovals: 2,
          requiredParticipants: 3,
          negativeDecisionRule: "approval-impossible",
          candidates: candidatesOf(...accountIds),
        },
      })
      for (const [index, voter] of order.entries()) {
        expect(
          await f.decide(workflowCase.id, {
            actorAccountId: accountIds[voter],
            action: voter === 2 ? "reject" : "approve",
            decidedAt: new Date(210 + index * 10),
            nextTask: hasNextTask ? decisionTask("final-review", [third], new Date(230)) : null,
          }),
        ).toEqual({
          caseStatus: index < 2 || hasNextTask ? "pending" : "approved",
          taskOutcome: index < 2 ? "pending" : "approved",
        })
        expect(await f.total("system_decision_tasks")).toBe(index === 2 && hasNextTask ? 2 : 1)
      }
      const attestations = await new SystemProposals(f.context).listAttestations(workflowCase.id)
      if (attestations instanceof Error) {
        throw attestations
      }
      expect(attestations.filter((item) => item.action === "reject")).toHaveLength(1)
    },
  )

  test.each([
    {
      rule: "approval-impossible",
      actions: ["reject", "reject"],
      outcomes: ["pending", "rejected"],
    },
    { rule: "any-reject", actions: ["reject"], outcomes: ["rejected"] },
    { rule: "approval-impossible", actions: ["return"], outcomes: ["returned"] },
  ] as const)(
    "承認不能と即時否決と差戻しでは、次の段階を開かずに案件を閉じる: %j",
    async ({ rule, actions, outcomes }) => {
      const f = await createFixture()
      const accountIds = [reviewer, second, third]
      const { workflowCase } = await f.start({
        task: {
          requiredApprovals: 2,
          requiredParticipants: 3,
          negativeDecisionRule: rule,
          candidates: candidatesOf(...accountIds),
        },
      })
      for (const [index, action] of actions.entries()) {
        expect(
          await f.decide(workflowCase.id, {
            actorAccountId: accountIds[index],
            action,
            decidedAt: new Date(210 + index * 10),
            nextTask: decisionTask("final-review", [third], new Date(220)),
          }),
        ).toEqual({ caseStatus: outcomes[index], taskOutcome: outcomes[index] })
        expect(await f.total("system_decision_tasks")).toBe(1)
      }
    },
  )

  test("誰も判断していない段階だけを付け替え、必要な人数と規則は変えない", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start({
      task: { requiredApprovals: 2, candidates: candidatesOf(reviewer, second) },
    })
    const reassign = async () => {
      const prepared = new PrepareWorkflowReassignment(f.context).execute({
        workflowCase: await f.find(workflowCase.id),
        candidates: candidatesOf(second, third),
        excludedAccountIds: [],
        reassignedAt: new Date(205),
      })
      return prepared instanceof Error
        ? prepared
        : new SaveWorkflowCase(f.context).execute({ statements: prepared.statements })
    }
    expect(await reassign()).toBe(true)
    const saved = await f.find(workflowCase.id)
    expect(saved.tasks.map((task) => [task.round, task.outcome, task.requiredApprovals])).toEqual([
      [1, "cancelled", 2],
      [2, null, 2],
    ])
    expect(await f.decide(workflowCase.id, { round: 2 })).toMatchObject({
      reason: "ineligible_decider",
    })
    expect(await f.decide(workflowCase.id, { round: 2, actorAccountId: third })).toEqual({
      caseStatus: "pending",
      taskOutcome: "pending",
    })
    expect(await reassign()).toMatchObject({ reason: "invalid_transition" })
  })
})

describe("版と取下げ", () => {
  test("修正再提出は旧Caseを閉じ、同じ公開番号の新しい提案版を作る", async () => {
    const f = await createFixture()
    const first = await f.start({ body: { b: 1, a: 10 } })
    const next = await f.submit({
      ...submission({ b: 1, a: 10 }, {}, new Date(220)),
      previousCaseId: first.workflowCase.id,
    })
    if (next instanceof Error) {
      throw next
    }
    expect(next.number).toBe(first.number)
    // 本文が同じでも版が違えば要約値も違うので、前の版を見た人は新しい版を判断できない。
    expect(next.proposal.digest).not.toBe(first.proposal.digest)
    await execSql(
      f.database,
      "INSERT INTO system_procedure_numbers (procedure_key) VALUES ('change')",
    )
    const proposals = new SystemProposals(f.context).withVisibility({})
    expect(await proposals.findByNumber(first.number)).toMatchObject({
      version: 2,
      bodyJson: '{"b":1,"a":10}',
      supersedesProposalId: first.proposal.id,
      caseId: next.workflowCase.id,
      status: "pending",
    })
    expect(await proposals.findByNumber(first.number, 1)).toMatchObject({
      version: 1,
      caseId: first.workflowCase.id,
      status: "cancelled",
      digest: first.proposal.digest,
    })
    expect(await proposals.findByNumber(first.number, 3)).toBeNull()
    expect(await proposals.findByNumber(first.number + 100, 1)).toBeNull()
    for (const version of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(await proposals.findByNumber(first.number, version)).toBeInstanceOf(Error)
    }
    const hidden = new SystemProposals(f.context).withVisibility({
      visibleCompletionOperationKeys: [],
    })
    expect(await hidden.findByNumber(first.number, 1)).toBeNull()
    expect(await f.total("system_proposal_numbers")).toBe(1)
  })

  test("取下げは提案を削除せず未完了TaskとCaseを閉じ、二度目は断る", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    expect(await f.cancel(workflowCase.id, new Date(210))).toBe(true)
    expect(await f.cancel(workflowCase.id, new Date(220))).toMatchObject({
      reason: "invalid_transition",
    })
    const saved = await f.find(workflowCase.id)
    expect(saved.status).toBe("cancelled")
    expect(saved.tasks.map((task) => task.outcome)).toEqual(["cancelled"])
    expect(await f.total("system_proposals")).toBe(1)
  })

  test("無い案件と識別子でない値は null を返す", async () => {
    const f = await createFixture()
    for (const caseId of [crypto.randomUUID(), "not-a-case"]) {
      expect(await new FindWorkflowCase(f.context).execute({ caseId })).toBeNull()
    }
  })
})

describe("同時の書き込み", () => {
  const prepareDecision = async (
    f: Awaited<ReturnType<typeof createFixture>>,
    caseId: string,
    accountId: string,
  ) => {
    const prepared = new PrepareWorkflowDecision(f.context).execute({
      workflowCase: await f.find(caseId),
      taskKey: "review",
      round: 1,
      actorAccountId: accountId,
      representedAccountId: accountId,
      delegationId: null,
      action: "approve",
      comment: null,
      decidedAt: new Date(210),
      nextTask: null,
    })
    if (prepared instanceof Error) {
      throw prepared
    }
    return prepared
  }

  test("同じ段階の判断が重なると後の保存は競合になり、読み直せば両方が数えられる", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start({
      task: { requiredApprovals: 2, candidates: candidatesOf(reviewer, second) },
    })
    const save = new SaveWorkflowCase(f.context)
    const early = await prepareDecision(f, workflowCase.id, reviewer)
    const late = await prepareDecision(f, workflowCase.id, second)
    expect(await save.execute({ statements: early.statements })).toBe(true)
    const conflict = await save.execute({ statements: late.statements })
    expect(conflict).toBeInstanceOf(ConflictError)
    expect(conflict).toMatchObject({ code: "workflow_case_changed" })
    expect(await f.total("system_human_attestations")).toBe(1)
    const again = await prepareDecision(f, workflowCase.id, second)
    expect(await save.execute({ statements: again.statements })).toBe(true)
    expect((await f.find(workflowCase.id)).status).toBe("approved")
  })

  test("判断の準備中に取り下げられたら、判断を保存しない", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    const prepared = await prepareDecision(f, workflowCase.id, reviewer)
    expect(await f.cancel(workflowCase.id, new Date(205))).toBe(true)
    expect(
      await new SaveWorkflowCase(f.context).execute({ statements: prepared.statements }),
    ).toMatchObject({ code: "workflow_case_changed" })
    expect(await f.total("system_human_attestations")).toBe(0)
  })

  test("業務の側の確かめが止めたら、判断も残さず元の失敗を返す", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    const refused = await f.decide(workflowCase.id, {
      guards: [f.database.prepare("SELECT json_extract('{}', 'authority_changed')")],
    })
    expect(refused).toBeInstanceOf(Error)
    expect(refused).not.toBeInstanceOf(ConflictError)
    expect(await f.total("system_human_attestations")).toBe(0)
    expect((await f.find(workflowCase.id)).status).toBe("pending")
    expect(await f.decide(workflowCase.id)).toEqual({
      caseStatus: "approved",
      taskOutcome: "approved",
    })
  })
})

describe("実行の許可", () => {
  const grantProps = {
    operationKey: "change.apply",
    grantedToAccountId: creator,
    grantedAt: new Date(210),
    expiresAt: new Date(400),
  }

  test("承認した判断と同じバッチで出し、後で本人だけが期限までに一度だけ使える", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    const approved = new PrepareWorkflowDecision(f.context).execute({
      workflowCase: await f.find(workflowCase.id),
      taskKey: "review",
      round: 1,
      actorAccountId: reviewer,
      representedAccountId: reviewer,
      delegationId: null,
      action: "approve",
      comment: null,
      decidedAt: new Date(210),
      nextTask: null,
    })
    if (approved instanceof Error) {
      throw approved
    }
    const granted = new PrepareWorkflowGrant(f.context).execute({
      ...grantProps,
      workflowCase: approved.workflowCase,
    })
    if (granted instanceof Error) {
      throw granted
    }
    const save = new SaveWorkflowCase(f.context)
    expect(await save.execute({ statements: granted.statements })).toBe(true)
    const saved = await f.find(workflowCase.id)
    expect(saved.status).toBe("approved")
    expect(saved.grants).toMatchObject([{ ...grantProps, usedAt: null }])
    const use = (accountId: string, executedAt: Date) =>
      new PrepareWorkflowExecution(f.context).execute({
        workflowCase: saved,
        operationKey: "change.apply",
        accountId,
        executedAt,
      })
    expect(use(reviewer, new Date(300))).toMatchObject({ reason: "invalid_transition" })
    expect(use(creator, new Date(400))).toMatchObject({ reason: "authorization_expired" })
    const executed = use(creator, new Date(300))
    if (executed instanceof Error) {
      throw executed
    }
    expect(await save.execute({ statements: executed.statements })).toBe(true)
    expect(await save.execute({ statements: executed.statements })).toMatchObject({
      code: "workflow_case_changed",
    })
    const done = await f.find(workflowCase.id)
    expect(done.status).toBe("executed")
    expect(done.grants).toMatchObject([{ usedAt: new Date(300) }])
  })

  test("許可を出した後に停止された人は、許可を使えない", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    await f.decide(workflowCase.id)
    const save = new SaveWorkflowCase(f.context)
    const granted = new PrepareWorkflowGrant(f.context).execute({
      ...grantProps,
      workflowCase: await f.find(workflowCase.id),
    })
    if (granted instanceof Error) {
      throw granted
    }
    expect(await save.execute({ statements: granted.statements })).toBe(true)
    await f.database
      .prepare(
        "UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=250 WHERE id=?",
      )
      .bind(creator)
      .run()
    const executed = new PrepareWorkflowExecution(f.context).execute({
      workflowCase: await f.find(workflowCase.id),
      operationKey: "change.apply",
      accountId: creator,
      executedAt: new Date(300),
    })
    if (executed instanceof Error) {
      throw executed
    }
    expect(await save.execute({ statements: executed.statements })).toMatchObject({
      code: "workflow_account_unavailable",
    })
    expect((await f.find(workflowCase.id)).status).toBe("approved")
  })

  test("停止した人には許可を出さない", async () => {
    const f = await createFixture()
    const { workflowCase } = await f.start()
    await f.decide(workflowCase.id)
    const granted = new PrepareWorkflowGrant(f.context).execute({
      ...grantProps,
      workflowCase: await f.find(workflowCase.id),
      grantedToAccountId: suspended,
    })
    if (granted instanceof Error) {
      throw granted
    }
    expect(
      await new SaveWorkflowCase(f.context).execute({ statements: granted.statements }),
    ).toMatchObject({ code: "workflow_account_unavailable" })
    expect(await f.total("system_execution_authorizations")).toBe(0)
  })
})

describe("申請の本文に載せない残りを見せてよい、判断する人", () => {
  const body = { record_id: "record", record_revision: 1 }

  const submitted = async (task: Partial<ResolvedDecisionTask> = {}) => {
    const f = await createFixture()
    await execSql(
      f.database,
      "INSERT INTO system_procedure_numbers (procedure_key) VALUES ('change')",
    )
    return { ...f, ...(await f.start({ body, task })) }
  }

  /** 判断する人なら、見せる時にも同じことを確かめる文を返す。 */
  const authorize = (
    f: Awaited<ReturnType<typeof submitted>>,
    accountId: AccountIdValue["value"],
    patch: Partial<Parameters<AuthorizeSubmissionDecider["execute"]>[0]> & { at?: Date } = {},
  ) => {
    const { at = new Date(210), ...props } = patch
    return new AuthorizeSubmissionDecider(openSystemAccess(f.context, accountId, at)).execute({
      number: f.number,
      procedure: "change@1",
      payload: { record_revision: 1, record_id: "record" },
      author: creator,
      ...props,
    })
  }

  test("今の段階で判断できる候補と、もう判断した人に限り、段階が決まったら残りの候補を外す", async () => {
    const f = await submitted({
      candidates: [
        ...candidatesOf(reviewer),
        ...candidatesOf(second).map((candidate) => ({
          ...candidate,
          source: "escalation" as const,
          eligibleFrom: new Date(300),
        })),
      ],
    })
    expect(await authorize(f, reviewer)).not.toBeNull()
    for (const accountId of [creator, second, third]) {
      expect(await authorize(f, accountId)).toBeNull()
    }
    // 期限の後に加わる候補は、加わる時刻から。
    const late = await authorize(f, second, { at: new Date(300) })
    if (late === null || late instanceof Error) {
      throw late ?? new Error("escalated candidate was refused")
    }
    await f.database.batch([late])
    await f.decide(f.workflowCase.id)
    expect(await authorize(f, second, { at: new Date(300) })).toBeNull()
    await expect(f.database.batch([late])).rejects.toThrow()
    expect(await authorize(f, reviewer)).not.toBeNull()
  })

  test("候補から委任を受けた人は、委任を認める段階で、外されていないときだけ含める", async () => {
    for (const [task, allowed] of [
      [{}, true],
      [{ delegationPolicy: "forbidden" }, false],
      [{ excludedAccountIds: [second] }, false],
    ] as const) {
      const f = await submitted(task)
      await insertDelegation(f.database, "5f0d8b9e-2a64-4c1b-9d7e-8a3c6f1e2b40", second)
      expect((await authorize(f, second)) !== null).toBe(allowed)
    }
  })

  test("代理で見られる範囲は受信箱、申請の詳細、参照、証憑でそろう", async () => {
    for (const [task, allowed] of [
      [{}, true],
      [{ delegationPolicy: "forbidden" }, false],
      [{ excludedAccountIds: [second] }, false],
      [{ candidates: candidatesOf(third) }, false],
    ] as const) {
      const f = await submitted(task)
      await insertDelegation(f.database, crypto.randomUUID(), second)
      await checkVisibility(f, allowed)
    }
  })

  const checkVisibility = async (f: Awaited<ReturnType<typeof submitted>>, allowed: boolean) => {
    const at = new Date(210)
    const proposals = new SystemProposals(f.context).withVisibility({})
    const inbox = await proposals.list({
      creatorAccountIds: null,
      actorAccountId: second,
      statuses: ["pending"],
      procedureKey: null,
      createdFrom: null,
      createdTo: null,
      includeCancelled: false,
      sort: "created_at_desc",
      limit: 1,
      offset: 0,
      at,
    })
    expect(inbox).toMatchObject({ total: allowed ? 1 : 0 })
    const references = await new ReadSystemWorkflowReferences(
      f.context,
    ).readSystemWorkflowReferences({
      numbers: [f.number],
      actorAccountId: second,
      includeAll: false,
      at,
    })
    expect(references).toHaveLength(allowed ? 1 : 0)
    const documentAccess = await authorize(f, second)
    if (documentAccess instanceof Error) {
      throw documentAccess
    }
    expect(documentAccess !== null).toBe(allowed)
    const canDecide = (round: number) =>
      proposals.isPendingDecider({
        caseId: f.workflowCase.id,
        actorAccountId: second,
        taskKey: "review",
        round,
        at,
      })
    expect(await canDecide(1)).toBe(allowed)
    expect(await canDecide(2)).toBe(false)
  }

  test("本人が判断すると、合議の途中でも委任先の判断待ちと証憑の閲覧を終える", async () => {
    const f = await submitted({ candidates: candidatesOf(reviewer, third), requiredApprovals: 2 })
    await insertDelegation(f.database, crypto.randomUUID(), second)
    const access = await authorize(f, second)
    if (access === null || access instanceof Error) {
      throw access ?? new Error("delegate was refused")
    }
    expect(await f.decide(f.workflowCase.id)).toMatchObject({ caseStatus: "pending" })
    await checkVisibility(f, false)
    await expect(f.database.batch([access])).rejects.toThrow()
  })

  test("委任者の利用停止、委任の開始前と終了時刻以降、再委任では判断待ちも証憑も見えない", async () => {
    for (const start of [100, 211, 210]) {
      const f = await submitted()
      await insertDelegation(f.database, crypto.randomUUID(), second, start)
      if (start === 100) {
        await execSql(
          f.database,
          `UPDATE system_accounts SET status = 'suspended', token_version = 1 WHERE id = '${reviewer}'`,
        )
      }
      await checkVisibility(f, start === 210)
      expect(await authorize(f, second, { at: new Date(500) })).toBeNull()
    }
    const f = await submitted()
    await insertDelegation(f.database, crypto.randomUUID(), third)
    await execSql(
      f.database,
      `INSERT INTO system_delegations (id, delegator_account_id, delegate_account_id, starts_at, ends_at, created_at)
       VALUES ('${crypto.randomUUID()}', '${third}', '${second}', 100, 500, 100)`,
    )
    await checkVisibility(f, false)
  })

  test("代理の判断時刻より後の取り消しも保存前に確定すれば判断を止める", async () => {
    const f = await submitted()
    const id = crypto.randomUUID()
    await insertDelegation(f.database, id, second)
    const decision = new PrepareWorkflowDecision(f.context).execute({
      workflowCase: await f.find(f.workflowCase.id),
      taskKey: "review",
      round: 1,
      actorAccountId: second,
      representedAccountId: reviewer,
      delegationId: id,
      action: "approve",
      comment: null,
      decidedAt: new Date(210),
      nextTask: null,
    })
    if (decision instanceof Error) {
      throw decision
    }
    await execSql(f.database, "UPDATE system_delegations SET revoked_at = 211")
    expect(
      await new SaveWorkflowCase(f.context).execute({ statements: decision.statements }),
    ).toMatchObject({ code: "workflow_delegation_ended" })
    expect(await f.total("system_human_attestations")).toBe(0)
    await checkVisibility(f, false)
  })

  test("手続き、本文、申請した人の違う申請では、候補も断る", async () => {
    const f = await submitted()
    for (const patch of [
      { procedure: "change@2" },
      { procedure: undefined },
      { payload: { ...body, record_revision: 2 } },
      { author: third },
      { number: f.number + 1 },
    ]) {
      expect(await authorize(f, reviewer, patch)).toBeNull()
    }
    expect(await authorize(f, reviewer, { author: null })).not.toBeNull()
  })
})
