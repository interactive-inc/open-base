import { createContext } from "@open-base/core/lib/database/create-context"
import { ConflictError, ForbiddenError, UnprocessableError } from "@open-base/core/lib/errors"
import { captureMethod } from "@tests/capture-method"
import { ResolveCompanyProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task.adapter"
import { afterEach, expect, vi, test } from "vitest"
import { crowdDecisionTask } from "@tests/company/crowd-decision-task.test-support"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-governance-task.adapter"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"

async function fixture(requiredParticipants = 2) {
  const c = await createGovernanceTaskTestContext()
  if (requiredParticipants !== 2) {
    const body = c.resources.find((resource) => resource.type === "collective-body")
    if (body === undefined) {
      throw new Error("collective body missing")
    }
    await c.write([
      {
        ...body,
        revision: 2,
        attributes: { ...body.attributes, quorumValue: requiredParticipants },
      },
    ])
  }
  const first = c.people[1]
  const second = c.people[2]
  if (first === undefined || second === undefined) {
    throw new Error("reviewers missing")
  }
  const finalStep = { ...c.step, key: "zz-final-review", name: "Final review" }
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: { version: 1, steps: [c.step, finalStep] },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const definition = ProcedureDefinitionEntity.create({
    key: "authority_review",
    revision: 1,
    title: "Review",
    category: "review",
    description: null,
    inputSchema: { fields: [] },
    decisionPolicy: { ...policy },
    completionOperationKey: null,
    createdByAccountId: c.creator.accountId,
    createdAt: c.at,
  })
  if (definition instanceof Error) {
    throw definition
  }
  const published = await new SystemProcedureRepository(c.context).publish(definition)
  if (published !== true) {
    throw published
  }
  const task = await new ResolveCompanyGovernanceTaskAdapter(c.context).resolve({
    step: c.step,
    payload: { amount: 500 },
    subjectEmployeeId: c.creator.employeeId,
    excludedEmployeeIds: new Set([c.creator.employeeId]),
    openedAt: c.at,
    dueAt: null,
    resolvedAt: c.at,
  })
  if (task instanceof Error) {
    throw task
  }
  const driver = createWorkflowDriver(createContext(c.database))
  const started = await driver.start({
    guards: task.guards,
    procedureKey: definition.key,
    procedureRevision: 1,
    body: { amount: 500 },
    createdByAccountId: c.creator.accountId,
    createdAt: c.at,
    firstTask: task.task,
  })
  if (started instanceof Error) {
    throw started
  }
  const query = new SystemProposals(c.context).withVisibility({})
  const read = async () => {
    const proposal = await query.findByNumber(started.number)
    if (proposal instanceof Error || proposal === null) {
      throw proposal
    }
    return proposal
  }
  const prepare = async (
    person: typeof first,
    action: "approve" | "reject" = "approve",
    decidedAt = c.at,
  ) => {
    const proposal = await read()
    return new PrepareProcedureDecision(c.context).execute({
      caseId: started.workflowCase.id,
      decisionPolicyJson: proposal.decisionPolicyJson,
      actor: person,
      action,
      decisionTarget: {
        proposalVersion: proposal.version,
        proposalDigest: proposal.digest,
        taskKey: proposal.currentTaskKey ?? proposal.lastTaskKey,
        taskRound: proposal.currentTaskRound ?? proposal.lastTaskRound,
      },
      comment: null,
      decidedAt,
      authoritySubject: null,
    })
  }
  const save = (prepared: Exclude<Awaited<ReturnType<typeof prepare>>, Error>) =>
    new SaveWorkflowCase(c.context).execute({
      before: prepared.guards,
      statements: prepared.statements,
    })
  /** 判断を一つ保存し、案件と、判断した段階がどうなったかを返す。 */
  const decide = async (person: typeof first, action: "approve" | "reject" = "approve") => {
    const taskKey = (await read()).currentTaskKey
    const prepared = await prepare(person, action)
    if (prepared instanceof Error) {
      throw prepared
    }
    const saved = await save(prepared)
    if (saved instanceof Error) {
      throw saved
    }
    return {
      caseStatus: prepared.workflowCase.status,
      taskOutcome:
        prepared.workflowCase.tasks.find((each) => each.key === taskKey)?.outcome ?? "pending",
    }
  }
  return { ...c, first, second, read, prepare, save, decide, finalStep, query, started }
}

const pending = { caseStatus: "pending", taskOutcome: "pending" }

test("同じ時刻に進む二段階の合議で、最後に表示する判断対象を保持する", async () => {
  const c = await fixture()
  expect(await c.prepare(c.creator)).toBeInstanceOf(ForbiddenError)
  expect(await c.decide(c.first)).toEqual(pending)
  expect((await c.read()).currentTaskKey).toBe(c.step.key)
  expect(await c.decide(c.second)).toEqual({ caseStatus: "pending", taskOutcome: "approved" })
  expect((await c.read()).currentTaskKey).toBe(c.finalStep.key)
  expect(await c.decide(c.first)).toEqual(pending)
  expect(await c.decide(c.second)).toEqual({ caseStatus: "approved", taskOutcome: "approved" })
  expect((await c.read()).lastTaskKey).toBe(c.finalStep.key)
  expect(await c.prepare(c.first)).toMatchObject({
    constructor: ConflictError,
    code: "already_decided",
  })
})

test("判断できる人は会社の日付で決まり、日本では朝9時を待たずに、日付が変われば外れる", async () => {
  const c = await fixture()
  // 日本の明日の0時。協定世界時では、まだ今日の15時。
  const midnight = new Date(`${c.resources[0]!.effectiveFrom}T15:00:00Z`)
  const tomorrow = new Date(midnight.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
  await endEmployment(c.database, c.first.employeeId, tomorrow)
  const approveAt = async (decidedAt: Date) => {
    const prepared = await c.prepare(c.first, "approve", decidedAt)
    return prepared instanceof Error ? prepared.code : prepared.action
  }

  expect(await approveAt(new Date(midnight.getTime() - 1))).toBe("approve")
  expect(await approveAt(midnight)).toBe("forbidden")
})

test("準備後の会社資格変更は判断と後続段階を巻き戻す", async () => {
  const c = await fixture()
  const prepared = await c.prepare(c.first)
  if (prepared instanceof Error) {
    throw prepared
  }
  const membership = c.resources.find((resource) => resource.id === "membership:0")
  if (membership === undefined) {
    throw new Error("membership missing")
  }
  await c.write([
    { ...membership, revision: 2, attributes: { ...membership.attributes, voting: false } },
  ])
  expect(await c.save(prepared)).toBeInstanceOf(Error)
  expect(await c.prepare(c.first)).toBeInstanceOf(ForbiddenError)
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toEqual([])
  expect(await c.query.listTasks(c.started.workflowCase.id)).toHaveLength(1)
})

test("最後の反対票で参加定足数を満たすと、次段階を開始し最終段階だけ案件を承認する", async () => {
  const c = await fixture(3)
  const third = c.people[3]
  if (third === undefined) {
    throw new Error("third reviewer missing")
  }
  for (const taskKey of [c.step.key, c.finalStep.key]) {
    expect((await c.read()).currentTaskKey).toBe(taskKey)
    expect(await c.decide(c.first)).toEqual(pending)
    expect(await c.decide(c.second)).toEqual(pending)
    expect(await c.decide(third, "reject")).toEqual({
      caseStatus: taskKey === c.step.key ? "pending" : "approved",
      taskOutcome: "approved",
    })
  }
  expect((await c.read()).status).toBe("approved")
  const attestations = await c.query.listAttestations(c.started.workflowCase.id)
  if (attestations instanceof Error) {
    throw attestations
  }
  expect(attestations.filter((item) => item.action === "reject")).toHaveLength(2)
})

test("準備後にほかの人の判断が保存されたら保存を断り、読み直した判断で合議の次段階を開く", async () => {
  const c = await fixture(3)
  const third = c.people[3]
  if (third === undefined) {
    throw new Error("third reviewer missing")
  }
  expect(await c.decide(c.first)).toEqual(pending)
  const stale = await c.prepare(third, "reject")
  if (stale instanceof Error) {
    throw stale
  }
  expect(stale.workflowCase.pendingTask?.key).toBe(c.step.key)
  expect(await c.decide(c.second)).toEqual(pending)
  expect(await c.save(stale)).toMatchObject({ code: "workflow_case_changed" })
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(2)

  expect(await c.decide(third, "reject")).toEqual({
    caseStatus: "pending",
    taskOutcome: "approved",
  })
  expect((await c.read()).currentTaskKey).toBe(c.finalStep.key)
})

// 次段階だけの障害を差し込み、現在の判断者の資格検査は実際に通す。
afterEach(() => {
  restoreNext?.()
  restoreNext = undefined
})
let restoreNext: (() => void) | undefined

type Resolution = Awaited<ReturnType<ResolveCompanyProcedureTaskAdapter["execute"]>>

/** 次段階を決めた答えを差し替える。 */
function replaceNext(replace: (next: Exclude<Resolution, null | Error>) => Resolution) {
  const original = captureMethod(ResolveCompanyProcedureTaskAdapter.prototype, "execute")
  const resolver = vi
    .spyOn(ResolveCompanyProcedureTaskAdapter.prototype, "execute")
    .mockImplementation(async function (this: ResolveCompanyProcedureTaskAdapter, props) {
      const next = await original(this, props)
      if (next === null || next instanceof Error) {
        throw new Error("next task missing")
      }
      return replace(next)
    })
  restoreNext = () => resolver.mockRestore()
}

const brokenNext = {
  決められない: () => replaceNext(() => new Error("next authority unavailable")),
  // 会社側の解決は成功させ、共通基盤の候補数上限で段階の作成を失敗させる。
  候補が101人で開けない: () => {
    const resolver = crowdDecisionTask()
    restoreNext = () => resolver.mockRestore()
  },
}

test.each([{ cause: "決められない" }, { cause: "候補が101人で開けない" }] as const)(
  "次段階が$causeときも、段階が承認で閉じるまでの判断は残し、閉じる判断だけを断る",
  async ({ cause }) => {
    const c = await fixture(3)
    const third = c.people[3]
    if (third === undefined) {
      throw new Error("third reviewer missing")
    }
    brokenNext[cause]()
    expect(await c.decide(c.first)).toEqual(pending)
    expect(await c.decide(c.second, "reject")).toEqual(pending)
    expect(await c.prepare(third)).toMatchObject({
      constructor: UnprocessableError,
      code: "workflow_unresolvable",
    })
    expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(2)
    expect(await c.query.listTasks(c.started.workflowCase.id)).toHaveLength(1)
    expect(await c.decide(third, "reject")).toEqual({
      caseStatus: "rejected",
      taskOutcome: "rejected",
    })
  },
)

test("次段階の資格が準備の後で変わったら、判断を保存しない", async () => {
  const c = await fixture()
  await c.decide(c.first)
  replaceNext((next) => ({
    ...next,
    guards: [c.database.prepare("SELECT json_extract('{}', 'next_qualification_changed')")],
  }))
  const prepared = await c.prepare(c.second)
  if (prepared instanceof Error) {
    throw prepared
  }
  expect(await c.save(prepared)).toBeInstanceOf(Error)
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(1)
  expect((await c.read()).currentTaskKey).toBe(c.step.key)
})
