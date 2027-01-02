import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { CreateDelegation } from "@open-base/core/approval/workflow/application/create-delegation"
import { RevokeDelegation } from "@open-base/core/approval/workflow/application/revoke-delegation"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"
import { ReadDelegableProposal } from "@open-base/core/approval/workflow/interface/queries/read-delegable-proposal"
import { ListDelegations } from "@open-base/core/approval/workflow/interface/queries/list-delegations"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"

const [creator, delegator, delegate, other, agent] = [1, 2, 3, 4, 5].map(
  (index) => new AccountIdValue({ value: testAccountId(index) }).value,
) as [
  AccountIdValue["value"],
  AccountIdValue["value"],
  AccountIdValue["value"],
  AccountIdValue["value"],
  AccountIdValue["value"],
]
const change = new ProcedureKeyValue({ value: "change" }).value
const transfer = new ProcedureKeyValue({ value: "transfer" }).value

const subject = { context: "records", kind: "entry", id: "entry-1", version: "1" }

async function createFixture() {
  const database = await createLocalD1Database()
  const accounts = [creator, delegator, delegate, other, agent]
  await execSql(
    database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES ${accounts.map((id) => `('${id}', 'active', 0, 1, 1)`).join(",")};
     INSERT INTO system_principals (id, account_id, kind, name, revision, created_at, updated_at)
       VALUES ${accounts.map((id) => `('${testDerivedId("principal", id)}', '${id}', '${id === agent ? "agent" : "human"}', 'Example', 1, 1, 1)`).join(",")};
     INSERT INTO system_procedure_definitions (key, current_revision, status, created_at, updated_at)
       VALUES ${[change, transfer].map((key) => `('${key}', 1, 'active', 1, 1)`).join(",")};
     INSERT INTO system_procedure_numbers (procedure_key) VALUES ('change'), ('transfer');
     INSERT INTO system_procedure_definition_revisions
       (procedure_key, revision, title, category, input_schema_json, decision_policy_json, created_by_account_id, created_at)
       VALUES ${[change, transfer].map((key) => `('${key}', 1, 'Example', 'operation', '{}', '{}', '${creator}', 1)`).join(",")};`,
  )

  const create = (
    props: Partial<Parameters<CreateDelegation["execute"]>[0]> = {},
    connection: D1Database = database,
  ) => {
    const context = createContext(connection)
    return new CreateDelegation(context, {
      delegationRepository: new DelegationRepository(context),
    }).execute({
      delegatorAccountId: delegator,
      delegateAccountId: delegate,
      procedureKey: null,
      createdAt: new Date(100),
      startsAt: new Date(100),
      endsAt: new Date(200),
      ...props,
    })
  }

  const revoke = (
    number: number,
    props: Partial<Parameters<RevokeDelegation["execute"]>[0]> = {},
    connection: D1Database = database,
  ) => {
    const context = createContext(connection)
    return new RevokeDelegation(context, {
      delegationRepository: new DelegationRepository(context),
    }).execute({ number, delegatorAccountId: delegator, revokedAt: new Date(150), ...props })
  }

  return { database, create, revoke, context: createContext(database) }
}

test("委任を番号付きで残し、任せた人と任された人の一覧に、始まりの順で載せる", async () => {
  const f = await createFixture()
  const later = await f.create({
    startsAt: new Date(300),
    endsAt: new Date(400),
    procedureKey: change,
  })
  expect(later).toMatchObject({ number: 1, procedureKey: change, subject: null })
  expect(await f.create({ subject })).toMatchObject({ number: 2, procedureKey: null, subject })
  expect(await f.revoke(1, { revokedAt: new Date(350) })).toMatchObject({ number: 1 })
  for (const accountId of [delegator, delegate]) {
    expect(await new ListDelegations(f.context).execute({ accountId })).toMatchObject([
      { number: 2, subject, revokedAt: null },
      { number: 1, procedureKey: change, revokedAt: new Date(350) },
    ])
  }
  expect(await new ListDelegations(f.context).execute({ accountId: other })).toEqual([])
})

test("期間も範囲も重なる委任だけを断る", async () => {
  const other1 = { ...subject, version: "2" }
  for (const { existing, added, overlaps } of [
    { existing: {}, added: {}, overlaps: true },
    { existing: {}, added: { delegatorAccountId: other }, overlaps: false },
    { existing: {}, added: { startsAt: new Date(200), endsAt: new Date(300) }, overlaps: false },
    { existing: {}, added: { startsAt: new Date(199), endsAt: new Date(300) }, overlaps: true },
    { existing: {}, added: { procedureKey: change }, overlaps: true },
    { existing: { procedureKey: change }, added: {}, overlaps: true },
    { existing: { procedureKey: change }, added: { procedureKey: change }, overlaps: true },
    { existing: { procedureKey: change }, added: { procedureKey: transfer }, overlaps: false },
    { existing: {}, added: { subject }, overlaps: true },
    { existing: { subject }, added: {}, overlaps: true },
    { existing: { subject }, added: { subject }, overlaps: true },
    { existing: { subject }, added: { subject: other1 }, overlaps: false },
    { existing: { subject }, added: { procedureKey: change }, overlaps: true },
    {
      existing: { subject, procedureKey: change },
      added: { subject, procedureKey: transfer },
      overlaps: false,
    },
  ]) {
    const f = await createFixture()
    expect(await f.create(existing)).toMatchObject({ number: 1 })
    expect({ existing, added, result: await f.create(added) }).toMatchObject(
      overlaps
        ? { result: { name: "ConflictError", code: "delegation_overlap" } }
        : { result: { number: 2 } },
    )
  }
})

test("取り消した期間には新しい委任を作れ、有効でない人かAIを含む委任は作れない", async () => {
  const f = await createFixture()
  await f.create()
  await f.revoke(1)
  expect(await f.create()).toMatchObject({ number: 2 })
  await execSql(
    f.database,
    `UPDATE system_accounts SET status = 'suspended', token_version = 1 WHERE id = '${other}'`,
  )
  for (const accountId of [other, agent]) {
    for (const refused of [{ delegatorAccountId: accountId }, { delegateAccountId: accountId }]) {
      expect(
        await f.create({ ...refused, startsAt: new Date(300), endsAt: new Date(400) }),
      ).toMatchObject({ code: "delegation_account_unavailable" })
    }
  }
  expect(await f.create({ delegateAccountId: delegator })).toMatchObject({
    reason: "invalid_shape",
  })
})

test("無い委任、ほかの人の委任、取り消した委任は、同じく無いものとして断る", async () => {
  const f = await createFixture()
  await f.create()
  for (const refused of [await f.revoke(9), await f.revoke(1, { delegatorAccountId: delegate })]) {
    expect(refused).toBeInstanceOf(NotFoundError)
  }
  const overlapped = interruptLocalD1(f.database, /update "system_delegations"/i, () => f.revoke(1))
  const late = await f.revoke(1, {}, overlapped)
  expect(late).toBeInstanceOf(ConflictError)
  expect(late).toMatchObject({ code: "delegation_changed" })
  expect(await f.revoke(1)).toBeInstanceOf(NotFoundError)
})

test("手続きと案件を両方限った委任は、どちらにも合う案件の判断だけに効く", async () => {
  const f = await createFixture()
  const at = new Date(150)
  const driver = createWorkflowDriver(f.context)
  const cases = []
  for (const [procedureKey, version] of [
    [change, "1"],
    [change, "2"],
    [transfer, "1"],
  ] as const) {
    const started = await driver.start({
      procedureKey,
      procedureRevision: 1,
      body: {},
      createdByAccountId: creator,
      createdAt: at,
      subject: { ...subject, version },
      firstTask: {
        key: "review",
        requiredApprovals: 1,
        openedAt: at,
        dueAt: null,
        excludedAccountIds: [],
        candidates: [
          {
            accountId: delegator,
            source: "primary",
            evidenceContext: "authority",
            evidenceKind: "qualification",
            evidenceId: "evidence",
            evidenceVersion: "1",
            eligibilityDigest: null,
            eligibleFrom: null,
            resolvedAt: at,
          },
        ],
      },
    })
    if (started instanceof Error) {
      throw started
    }
    cases.push(started.workflowCase.id)
  }
  const delegation = await f.create({ procedureKey: change, subject })
  if (delegation instanceof Error) {
    throw delegation
  }
  const proposals = new SystemProposals(f.context).withVisibility({})
  const inbox = await proposals.list({
    creatorAccountIds: null,
    actorAccountId: delegate,
    statuses: null,
    procedureKey: null,
    createdFrom: null,
    createdTo: null,
    includeCancelled: true,
    sort: "created_at_desc",
    limit: 50,
    offset: 0,
    at,
  })
  if (inbox instanceof Error) {
    throw inbox
  }
  expect(inbox.proposals.map((proposal) => proposal.caseId)).toEqual([cases[0]])
  const task = { taskKey: "review", round: 1, actorAccountId: delegate }
  const found = await Promise.all(
    cases.map((caseId) =>
      proposals.findDelegation({ ...task, caseId, candidateAccountIds: [delegator], at }),
    ),
  )
  expect(found).toEqual([
    { id: delegation.id, representedAccountId: delegator, createdAt: delegation.createdAt },
    null,
    null,
  ])
  // 照会を通さずに判断しても、範囲の外の案件ではデータベースが断る。
  const decide = (caseId: string) =>
    driver.decide({
      ...task,
      caseId,
      representedAccountId: delegator,
      delegationId: delegation.id,
      action: "approve",
      comment: null,
      decidedAt: at,
      nextTask: null,
    })
  for (const caseId of cases.slice(1)) {
    expect(await decide(caseId)).toBeInstanceOf(Error)
  }
  expect(await decide(cases[0]!)).toEqual({ caseStatus: "approved", taskOutcome: "approved" })
})

test("申請の委任を保存する前に取り下げや段階の変更があれば、委任を残さない", async () => {
  const f = await createFixture()
  const at = new Date(120)
  const driver = createWorkflowDriver(f.context)
  const started = await driver.start({
    procedureKey: change,
    procedureRevision: 1,
    body: {},
    createdByAccountId: creator,
    createdAt: at,
    firstTask: {
      key: "review",
      requiredApprovals: 1,
      openedAt: at,
      dueAt: null,
      excludedAccountIds: [],
      candidates: [
        {
          accountId: delegator,
          source: "primary",
          evidenceContext: "authority",
          evidenceKind: "qualification",
          evidenceId: "evidence",
          evidenceVersion: "1",
          eligibilityDigest: null,
          eligibleFrom: null,
          resolvedAt: at,
        },
      ],
    },
  })
  if (started instanceof Error) {
    throw started
  }
  const scope = await new ReadDelegableProposal(f.context).execute({
    number: started.number,
    version: 1,
    type: { context: "company", kind: "application" },
    delegatorAccountId: delegator,
    delegateAccountId: delegate,
    at,
  })
  if (scope === null || scope instanceof Error) {
    throw scope ?? new Error("missing delegation target")
  }
  const request = { ...scope, createdAt: at, startsAt: at }
  expect(
    await f.create({ ...request, pendingTask: { ...scope.pendingTask, round: 2 } }),
  ).toMatchObject({ code: "delegation_target_changed" })
  expect(await f.create({ ...request, subject: { ...scope.subject, version: "2" } })).toMatchObject(
    { code: "delegation_target_changed" },
  )
  expect(await f.create({ ...request, procedureKey: transfer })).toMatchObject({
    code: "delegation_target_changed",
  })
  expect(await f.create({ ...request, subject: undefined })).toMatchObject({
    reason: "invalid_shape",
  })
  await driver.cancel(started.workflowCase.id, new Date(130))
  expect(await f.create(request)).toMatchObject({ code: "delegation_target_changed" })
  expect(await new ListDelegations(f.context).execute({ accountId: delegate })).toEqual([])
})
