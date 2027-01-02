import { storeLedgerVersions } from "@tests/company/store-ledger-versions.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { RecordApplicationDecision } from "@open-base/core/company/procedure/application/record-application-decision"
import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-governance-task.adapter"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { CreateDelegation } from "@open-base/core/approval/workflow/application/create-delegation"
import { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"
import { SaveWorkflowCase } from "@open-base/core/approval/workflow/interface/operations/save-workflow-case"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"

async function fixture(firstStartsLater = true, singleDelegation = false) {
  const setup = await createGovernanceTaskTestContext()
  // 委任は、アカウントができた後に作る。申請と判断はその2秒後にする。
  const c = { ...setup, at: new Date(setup.at.getTime() + 2000) }
  const first = c.people[1]
  const second = c.people[2]
  if (first === undefined || second === undefined) {
    throw new Error("reviewers missing")
  }
  const delegate = c.people[3]
  if (delegate === undefined) {
    throw new Error("delegate missing")
  }
  const assignment = c.resources.find((resource) => resource.id === "assignment:approve")
  const membership = c.resources.find((resource) => resource.id === "membership:2")
  if (assignment === undefined || membership === undefined) {
    throw new Error("resources missing")
  }
  await c.write([
    {
      ...assignment,
      revision: 2,
      attributes: { ...assignment.attributes, delegationAllowed: true },
    },
    { ...membership, revision: 2, attributes: { ...membership.attributes, voting: false } },
  ])
  const delegations = new CreateDelegation(c.context, {
    delegationRepository: new DelegationRepository(c.context),
  })
  const createDelegation = async (person: typeof first, offset: number) => {
    const result = await delegations.execute({
      delegatorAccountId: person.accountId,
      delegateAccountId: delegate.accountId,
      procedureKey: null,
      startsAt: new Date(c.at.getTime() - offset),
      endsAt: new Date(c.at.getTime() + 7 * 86_400_000),
      createdAt: setup.at,
    })
    if (result instanceof Error) {
      throw result
    }
    return result
  }
  const firstDelegation = singleDelegation
    ? null
    : await createDelegation(first, firstStartsLater ? 500 : 1000)
  const secondDelegation = await createDelegation(second, firstStartsLater ? 1000 : 500)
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
    decisionPolicy: {
      schemaVersion: policy.schemaVersion,
      qualificationContext: policy.qualificationContext,
      approverRoles: policy.approverRoles,
      workflow: policy.workflow,
      workflowRevision: policy.workflowRevision,
    },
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
  const prepare = async (person: typeof first, decidedAt = c.at) => {
    const proposal = await read()
    return new PrepareProcedureDecision(c.context).execute({
      caseId: started.workflowCase.id,
      decisionPolicyJson: proposal.decisionPolicyJson,
      actor: person,
      action: "approve",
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
  const approve = async (person: typeof first) => {
    const prepared = await prepare(person)
    if (prepared instanceof Error) {
      throw prepared
    }
    const saved = await new SaveWorkflowCase(c.context).execute({
      before: prepared.guards,
      statements: prepared.statements,
    })
    if (saved instanceof Error) {
      throw saved
    }
    return prepared.workflowCase.status
  }
  return {
    ...c,
    first,
    second,
    delegate,
    firstDelegation,
    secondDelegation,
    read,
    prepare,
    approve,
    finalStep,
    query,
    started,
  }
}

test.each([{ decidedDelegatorStartsLater: true }, { decidedDelegatorStartsLater: false }])(
  "判断済み委任元を除き未判断の委任元を代表して保存する: %j",
  async (scenario) => {
    const c = await fixture(scenario.decidedDelegatorStartsLater)
    expect(await c.approve(c.first)).toBe("pending")
    expect(await c.approve(c.delegate)).toBe("pending")
    const attestations = await c.query.listAttestations(c.started.workflowCase.id)
    if (attestations instanceof Error) {
      throw attestations
    }
    expect(attestations.find((vote) => vote.actorAccountId === c.delegate.accountId)).toMatchObject(
      {
        representedAccountId: c.second.accountId,
        delegationId: c.secondDelegation.id,
        taskKey: c.step.key,
        round: 1,
      },
    )
  },
)

test("唯一の委任元が本人として判断済みなら、開いている段階でも代理の判断資格を認めない", async () => {
  const c = await fixture(true, true)
  expect(await c.approve(c.second)).toBe("pending")
  const current = await c.read()
  expect(current.currentTaskKey).toBe(c.step.key)
  expect(await c.prepare(c.delegate)).toBeInstanceOf(ForbiddenError)
  const votes = await c.query.listAttestations(c.started.workflowCase.id)
  if (votes instanceof Error) {
    throw votes
  }
  expect(votes.map((vote) => vote.representedAccountId)).toEqual([c.second.accountId])
})

test("代理人は未判断の委任元が残っていても、同じ段階で二度は判断できない", async () => {
  const c = await fixture()
  expect(await c.approve(c.delegate)).toBe("pending")
  expect(await c.prepare(c.delegate)).toMatchObject({
    constructor: ConflictError,
    code: "already_decided",
  })
  const votes = await c.query.listAttestations(c.started.workflowCase.id)
  if (votes instanceof Error) {
    throw votes
  }
  expect(votes.map((vote) => vote.actorAccountId)).toEqual([c.delegate.accountId])
})

test("代理の判断を保存する直前に委任が取り消されたら、判断を残さずに資格が変わったと返す", async () => {
  const c = await fixture(true, true)
  const proposal = await c.read()
  const database = interruptLocalD1(c.database, /insert into "system_human_attestations"/i, () =>
    c.database
      .prepare("UPDATE system_delegations SET revoked_at = ?1 WHERE id = ?2")
      .bind(c.at.getTime(), c.secondDelegation.id)
      .run(),
  )
  const context = { ...c.context, env: { ...c.context.env, DB: database } }

  expect(
    await new RecordApplicationDecision(context, {
      applications: new ApplicationWorkflowAdapter(context),
    }).execute({
      number: c.started.number,
      actor: c.delegate,
      action: "approve",
      decisionTarget: new ApplicationStateValue({ proposal }).decisionTarget,
      comment: null,
      decidedAt: c.at,
      authoritySubject: null,
    }),
  ).toMatchObject({ code: "authority_changed", cause: { code: "workflow_delegation_ended" } })
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toEqual([])
})

test("保存済み代理判断は委任元の後続本人判断後も元の委任と照合する", async () => {
  const c = await fixture(true, true)
  await c.approve(c.first)
  await c.approve(c.delegate)
  const votes = await c.query.listAttestations(c.started.workflowCase.id)
  if (votes instanceof Error) {
    throw votes
  }
  const original = votes.find((vote) => vote.actorAccountId === c.delegate.accountId)
  if (original === undefined) {
    throw new Error("delegated decision missing")
  }
  // 同じ段階の二重判断は禁止されるため、委任元の本人判断は後続段階で保存する。
  await c.approve(c.second)
  expect(
    await c.query.findDelegation({
      caseId: c.started.workflowCase.id,
      taskKey: original.taskKey,
      round: original.round,
      actorAccountId: original.actorAccountId,
      candidateAccountIds: [original.representedAccountId],
      delegationId: original.delegationId ?? undefined,
      at: c.at,
    }),
  ).toEqual({
    id: c.secondDelegation.id,
    representedAccountId: c.second.accountId,
    createdAt: c.secondDelegation.createdAt,
  })
})

test("単一の委任と本人判断を維持する", async () => {
  const c = await fixture(true, true)
  const prepared = await c.prepare(c.first)
  if (prepared instanceof Error) {
    throw prepared
  }
  expect(prepared.representedAccountId).toBe(c.first.accountId)
  expect(prepared.delegationId).toBeNull()
  await c.approve(c.first)
  await c.approve(c.delegate)
  const votes = await c.query.listAttestations(c.started.workflowCase.id)
  if (votes instanceof Error) {
    throw votes
  }
  expect(
    votes.map((vote) => ({ actor: vote.actorAccountId, represented: vote.representedAccountId })),
  ).toEqual(
    expect.arrayContaining([
      { actor: c.first.accountId, represented: c.first.accountId },
      { actor: c.delegate.accountId, represented: c.second.accountId },
    ]),
  )
})

test.each(["second", "delegate"] as const)(
  "今日の表が古い間も、委任時と別の雇用になった人の代理は認めない（%s）",
  async (side) => {
    const c = await fixture(true, true)
    const people = await new RevisionFixture({ database: c.database }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["employment"],
    })
    if (!people.ok) {
      throw people.cause
    }
    const employment = people.resources.find((r) => r.attributes.employeeId === c[side].employeeId)!
    const day = (days: number) =>
      CalendarDateValue.restore(
        new Date(c.at.getTime() + days * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10),
      )
    const period = {
      organizationId: employment.organizationId,
      state: employment.state,
      type: employment.type,
      attributes: employment.attributes,
    }
    // 台帳だけに次の雇用を用意し、今日の表にまだ反映していない状態にする。
    await storeLedgerVersions(c.database, [
      {
        ...period,
        id: employment.id,
        revision: employment.revision + 1,
        effectiveFrom: employment.effectiveFrom,
        effectiveTo: day(1),
      },
      { ...period, id: crypto.randomUUID(), revision: 1, effectiveFrom: day(2), effectiveTo: null },
    ])
    expect(await c.prepare(c.delegate)).not.toBeInstanceOf(Error)
    expect(await c.prepare(c.delegate, new Date(c.at.getTime() + 3 * 86_400_000))).toMatchObject({
      code: "forbidden",
      message: "delegation no longer applies",
    })
  },
)
