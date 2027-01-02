import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { ExecutionGrantEntity } from "@open-base/core/approval/workflow/domain/entities/execution-grant.entity"
import { HumanAttestationEntity } from "@open-base/core/approval/workflow/domain/entities/human-attestation.entity"
import { ProposalEntity } from "@open-base/core/approval/workflow/domain/entities/proposal.entity"
import { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { SystemCaseIdValue } from "@open-base/core/approval/workflow/domain/values/system-case-id.value"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"

const at = new Date("2026-08-16T00:00:00.000Z")
const account = (name: string) => new AccountIdValue({ value: testAccountId(name) }).value

const task = (key: string, names: ReadonlyArray<string>): ResolvedDecisionTask => ({
  key,
  requiredApprovals: names.length,
  openedAt: at,
  dueAt: null,
  candidates: names.map((name) => ({
    accountId: account(name),
    source: "primary",
    evidenceContext: "authority",
    evidenceKind: "qualification",
    evidenceId: name,
    evidenceVersion: "1",
    eligibilityDigest: null,
    eligibleFrom: null,
    resolvedAt: at,
  })),
  excludedAccountIds: [],
})

function ok<T>(value: T): Exclude<T, Error> {
  if (value instanceof Error) {
    throw value
  }
  return value as Exclude<T, Error>
}

async function proposed(
  props: Partial<
    Pick<Parameters<typeof WorkflowCaseEntity.propose>[0], "subject" | "firstTask">
  > = {},
) {
  const proposal = ok(
    await ProposalEntity.create({
      id: testLiteralId("proposal"),
      seriesId: testLiteralId("series"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 1,
      body: {},
      createdByAccountId: account("creator"),
      supersedesProposalId: null,
      createdAt: at,
    }),
  )
  return WorkflowCaseEntity.propose({
    id: new SystemCaseIdValue({ value: testLiteralId("case") }).value,
    proposal,
    subject: { context: "records", kind: "entry", id: "entry", version: "1" },
    firstTask: task("review", ["a", "b"]),
    ...props,
  })
}

const decide = (
  workflowCase: WorkflowCaseEntity,
  by: string,
  props: Partial<Omit<Parameters<WorkflowCaseEntity["decide"]>[0], "attestation">> &
    Readonly<{ action?: "approve" | "reject" | "return" }> = {},
) =>
  workflowCase.decide({
    taskKey: props.taskKey ?? "review",
    round: props.round ?? 1,
    nextTask: props.nextTask ?? null,
    attestation: ok(
      HumanAttestationEntity.create({
        id: crypto.randomUUID(),
        actorAccountId: account(by),
        representedAccountId: account(by),
        delegationId: null,
        action: props.action ?? "approve",
        comment: null,
        decidedAt: at,
      }),
    ),
  })

const approved = async () => ok(decide(ok(decide(ok(await proposed()), "a")), "b"))

const grant = (operationKey: string, grantedTo = "creator") =>
  ok(
    ExecutionGrantEntity.create({
      id: crypto.randomUUID(),
      operationKey,
      grantedToAccountId: account(grantedTo),
      grantedAt: at,
      expiresAt: new Date(at.getTime() + 1000),
    }),
  )

describe("WorkflowCaseEntity", () => {
  test("案件は提案の版、渡した対象、最初の段階を持って始まる", async () => {
    const workflowCase = ok(await proposed())
    expect(workflowCase).toMatchObject({
      status: "pending",
      stored: null,
      subject: { context: "records", kind: "entry", id: "entry", version: "1" },
    })
    expect(workflowCase.pendingTask?.key).toBe("review")
    expect(workflowCase.changes.map((change) => change.kind)).toEqual(["proposed", "task_opened"])
    expect(
      await proposed({ subject: { context: "Not a name", kind: "k", id: "1", version: "1" } }),
    ).toMatchObject({ reason: "invalid_shape" })
    expect(
      await proposed({
        firstTask: { ...task("review", ["a"]), openedAt: new Date(at.getTime() - 1) },
      }),
    ).toMatchObject({ reason: "invalid_chronology" })
  })

  test("段階が承認で閉じると次の段階を開き、次が無ければ案件を承認にする", async () => {
    const first = ok(decide(ok(await proposed()), "a", { nextTask: task("final", ["c"]) }))
    expect(first.pendingTask?.key).toBe("review")
    const opened = ok(decide(first, "b", { nextTask: task("final", ["c"]) }))
    expect(opened.status).toBe("pending")
    expect(opened.pendingTask?.key).toBe("final")
    const closed = ok(decide(opened, "c", { taskKey: "final" }))
    expect(closed.status).toBe("approved")
    expect(closed.pendingTask).toBeNull()
    expect(closed.changes.slice(-3).map((change) => change.kind)).toEqual([
      "attested",
      "task_closed",
      "status_changed",
    ])
  })

  test("前の段階で判断した人を、その段階で判断した人を入れずに答える", async () => {
    const first = ok(decide(ok(await proposed()), "a", { nextTask: task("final", ["c"]) }))
    const opened = ok(decide(first, "b", { nextTask: task("final", ["c"]) }))
    const closed = ok(decide(opened, "c", { taskKey: "final" }))
    for (const workflowCase of [opened, closed]) {
      expect(new Set(workflowCase.deciderAccountIdsBefore("final"))).toEqual(
        new Set([account("a"), account("b")]),
      )
      expect(workflowCase.deciderAccountIdsBefore("review")).toEqual([])
    }
  })

  test("次の段階を決められない失敗は、段階が承認で閉じるときだけ断る", async () => {
    const nextTask = new Error("no candidate")
    const workflowCase = ok(await proposed())
    expect(ok(decide(workflowCase, "a", { nextTask, action: "reject" })).status).toBe("rejected")
    const first = ok(decide(workflowCase, "a", { nextTask }))
    expect(decide(first, "b", { nextTask })).toMatchObject({
      reason: "next_task_unresolved",
      cause: nextTask,
    })
  })

  test("候補が多すぎて開けない次の段階も、段階が承認で閉じるときだけ、決められないとして断る", async () => {
    const names = Array.from({ length: 101 }, (_, index) => `next-${index}`)
    const nextTask = { ...task("final", names), requiredApprovals: 1 }
    const first = ok(decide(ok(await proposed()), "a", { nextTask }))
    expect(decide(first, "b", { nextTask })).toMatchObject({
      reason: "next_task_unresolved",
      cause: { reason: "invalid_shape" },
    })
  })

  test("見て決めた段階と回が今の段階でなければ、判断を断る", async () => {
    const workflowCase = ok(await proposed())
    for (const stale of [{ taskKey: "final" }, { round: 2 }]) {
      expect(decide(workflowCase, "a", stale)).toMatchObject({ reason: "invalid_transition" })
    }
    expect(decide(await approved(), "a")).toMatchObject({ reason: "invalid_transition" })
  })

  test("判断を待つ間だけ取り下げられ、集まった判断を残す", async () => {
    const cancelled = ok(ok(decide(ok(await proposed()), "a")).cancel(at))
    expect(cancelled).toMatchObject({ status: "cancelled", pendingTask: null })
    expect(cancelled.tasks[0]).toMatchObject({ outcome: "cancelled", closedAt: at })
    expect(cancelled.tasks[0]?.attestations).toHaveLength(1)
    expect(cancelled.cancel(at)).toMatchObject({ reason: "invalid_transition" })
  })

  test("次の版へは出した本人だけが引き継ぎ、承認した案件は引き継がない", async () => {
    const supersede = (workflowCase: WorkflowCaseEntity, by = "creator") =>
      workflowCase.supersede({ createdByAccountId: account(by), at })
    const workflowCase = ok(await proposed())
    expect(ok(supersede(workflowCase)).status).toBe("cancelled")
    const returned = ok(decide(workflowCase, "a", { action: "return" }))
    expect(supersede(returned)).toBe(returned)
    expect(supersede(workflowCase, "a")).toMatchObject({ reason: "invalid_transition" })
    expect(supersede(await approved())).toMatchObject({ reason: "invalid_transition" })
  })

  test("誰も判断していない段階だけを、人数と規則を変えずに次の回で開き直す", async () => {
    const workflowCase = ok(await proposed())
    const replacement = {
      candidates: task("review", ["c", "d"]).candidates,
      excludedAccountIds: [account("a")],
      at,
    }
    const reassigned = ok(workflowCase.reassign(replacement))
    expect(reassigned.tasks).toMatchObject([{ round: 1, outcome: "cancelled" }, { round: 2 }])
    expect(reassigned.pendingTask).toMatchObject({ requiredApprovals: 2, dueAt: null })
    expect(ok(decide(workflowCase, "a")).reassign(replacement)).toMatchObject({
      reason: "invalid_transition",
    })
    expect(
      workflowCase.reassign({ ...replacement, candidates: task("review", ["c"]).candidates }),
    ).toMatchObject({ reason: "invalid_shape" })
  })

  test("承認した案件だけに許可を出し、本人が全て使い終えたら実行済みにする", async () => {
    const pending = ok(await proposed())
    expect(pending.grantExecution(grant("apply"))).toMatchObject({ reason: "invalid_transition" })
    const granted = ok(
      ok((await approved()).grantExecution(grant("apply"))).grantExecution(grant("notify", "a")),
    )
    expect(granted.grantExecution(grant("apply", "b"))).toMatchObject({
      reason: "invalid_transition",
    })
    const use = (workflowCase: WorkflowCaseEntity, operationKey: string, by: string) =>
      workflowCase.useExecution({ operationKey, accountId: account(by), at })
    expect(use(granted, "apply", "a")).toMatchObject({ reason: "invalid_transition" })
    const partly = ok(use(granted, "apply", "creator"))
    expect(partly.status).toBe("approved")
    expect(use(partly, "apply", "creator")).toMatchObject({ reason: "authorization_already_used" })
    const executed = ok(use(partly, "notify", "a"))
    expect(executed.status).toBe("executed")
    expect(use(executed, "notify", "a")).toMatchObject({ reason: "invalid_transition" })
  })
})
