import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createProcedureCandidatesTestContext } from "@tests/company/procedure-candidates.test-support"
import { ResolveCompanyProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-task.adapter"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { describe, expect, test } from "vitest"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { createExternalIdentityImportTestContext } from "@tests/company/external-identity-import.test-support"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/procedure/interface/queries/revalidate-company-procedure-authority"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"

/** 誰か一人の承認で進み、期限の無い段階。 */
const anyOneTask = {
  dueAt: null,
  requiredApprovals: 1,
  requiredParticipants: 1,
  negativeDecisionRule: "any-reject",
  delegationPolicy: "allowed",
  returnPolicy: "allowed",
} as const

/** 最初の段階を、申請者に対して見る資格で開く。 */
async function resolveFirstTask(
  c: Awaited<ReturnType<typeof createProcedureCandidatesTestContext>>,
  policy: CompanyProcedureDecisionValue,
  excludedEmployeeIds: ReadonlySet<EmployeeId> = new Set(),
) {
  const applicant = await new CompanyEmployeeDirectory(c.context).findById(c.creator.employeeId)
  if (applicant === null || applicant instanceof Error) {
    throw applicant ?? new Error("applicant missing")
  }
  return new ResolveCompanyProcedureTaskAdapter(c.context).execute({
    policy,
    payload: {},
    applicant,
    authoritySubject: {
      employeeId: c.creator.employeeId,
      departmentCode: null,
      excludedEmployeeIds,
    },
    priorDeciderIds: [],
    afterTaskKey: null,
    openedAt: c.at,
  })
}

describe("Company Taskの判断時点の資格", () => {
  test("判断者のアカウントが指す従業員の番号が変われば、保存時に検知する", async () => {
    const fixture = await createExternalIdentityImportTestContext()

    expect((await fixture.application.execute(fixture.input)).kind).toBe("applied")

    const database = fixture.database
    const linked = await database
      .prepare("SELECT id, account_id FROM company_employees WHERE account_id IS NOT NULL")
      .first<{ id: string; account_id: string }>()

    if (linked === null) {
      throw new Error("Account correspondence missing")
    }

    const guard = await new CompanyAuthoritySnapshotGuard(createContext(database)).execute({
      employeeCodes: [],
      accountIds: [new AccountIdValue({ value: linked.account_id }).value],
    })

    if (guard instanceof Error) {
      throw guard
    }

    await database.batch([guard])
    await database
      .prepare("UPDATE company_employees SET code = 'RENUMBERED' WHERE id = ?1")
      .bind(linked.id)
      .run()
    await expect(database.batch([guard])).rejects.toThrow()
  })

  test("両製品の実migrationで、従業員指定の再検査と保存時の変更検知を行う", async () => {
    const fixture = await createExternalIdentityImportTestContext()
    expect((await fixture.application.execute(fixture.input)).kind).toBe("applied")
    const database = fixture.database
    const accountId = new AccountIdValue({
      value: String(
        await database
          .prepare("SELECT account_id FROM company_employees")
          .first<string>("account_id"),
      ),
    }).value
    const changeCode = async (employeeCode: string) => {
      const asOf = new ResolveCompanyBusinessDateService().resolve({
        now: fixture.clock.at.toISOString(),
        timeZone: "Asia/Tokyo",
      })
      if (asOf instanceof Error) {
        throw asOf
      }
      const repository = new RevisionFixture({ database })
      const snapshot = await repository.findMany({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        types: ["employee"],
        effectiveOn: asOf,
      })
      if (!snapshot.ok) {
        throw new Error("employee snapshot unavailable")
      }
      const employee = snapshot.resources[0]
      if (employee === undefined) {
        throw new Error("employee missing")
      }
      const change = CompanyChangeValue.create({
        commandId: crypto.randomUUID(),
        expectedRevision: snapshot.organizationRevision,
        actorAccountId: fixture.actor.accountId,
        reason: "Confirm employee code",
        recordedAt: fixture.clock.at.getTime(),
        resources: [
          {
            organizationId: employee.organizationId,
            type: employee.type,
            id: employee.id,
            revision: employee.revision + 1,
            state: employee.state,
            effectiveFrom: employee.effectiveFrom,
            effectiveTo: employee.effectiveTo,
            attributes: { ...employee.attributes, employeeCode },
          },
        ],
      })
      if (change instanceof Error) {
        throw change
      }
      expect((await repository.write(change)).kind).toBe("applied")
    }
    const step: CompanyProcedureStep = {
      key: "review",
      name: "Review",
      approvers: [{ type: "employee", employee_code: "REVIEWER" }],
      approval_mode: "any",
      condition_mode: "all",
      conditions: [],
      due_days: null,
      escalation_approvers: [],
      rejection_behavior: "reject",
      allow_delegation: true,
      exclude_prior_deciders: false,
    }
    const resolver = new RevalidateCompanyProcedureAuthority({
      env: { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" },
      var: {
        ...createContext(database).var,
        auditContext: {
          requestId: "authority-test",
          clientName: "api",
          clientIp: null,
          externalRequestId: null,
        },
      },
    })
    const input = {
      step,
      task: { ...anyOneTask, openedAt: fixture.clock.at },
      payload: {},
      representedAccountId: accountId,
      authoritySubject: {
        employeeId: null,
        departmentCode: null,
        excludedEmployeeIds: new Set<never>(),
      },
      decidedAt: fixture.clock.at,
    }
    expect(await resolver.execute(input)).toBeInstanceOf(Error)
    await changeCode("REVIEWER")
    expect(await resolver.execute(input)).toBe(true)
    const guard = await new CompanyAuthoritySnapshotGuard(createContext(database)).execute({
      employeeCodes: ["REVIEWER"],
      accountIds: [accountId],
    })
    if (guard instanceof Error) {
      throw guard
    }
    expect(await database.batch([guard])).toBeInstanceOf(Array)
    await changeCode("REPLACED")
    expect(await resolver.execute(input)).toBeInstanceOf(Error)
    const failure = await database
      .batch([database.prepare("UPDATE company_employees SET name = 'Uncommitted Name'"), guard])
      .then(
        () => null,
        (cause: unknown) => cause,
      )
    expect(failure).toBeInstanceOf(Error)
    expect(await database.prepare("SELECT name FROM company_employees").first<string>("name")).toBe(
      "Example Person",
    )
  })
})

/** 通常の経路で最初の段階を解決し、公開した手続として開始する。 */
async function startNormalProcedure(step: CompanyProcedureStep) {
  const c = await createProcedureCandidatesTestContext()
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: { version: 1, steps: [step] },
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
  const resolved = await resolveFirstTask(c, policy)
  if (resolved instanceof Error || resolved === null) {
    throw resolved ?? new Error("task missing")
  }
  const other = c.people[2]
  if (other === undefined) {
    throw new Error("second reviewer missing")
  }
  const driver = createWorkflowDriver(createContext(c.database))
  const started = await driver.start({
    guards: resolved.guards,
    procedureKey: definition.key,
    procedureRevision: 1,
    body: {},
    createdByAccountId: c.creator.accountId,
    createdAt: c.at,
    firstTask: resolved.task,
    subject: { context: "company", kind: "review", id: crypto.randomUUID(), version: "1" },
  })
  if (started instanceof Error) {
    throw started
  }
  const approve = (accountId: typeof other.accountId) =>
    driver.decide({
      caseId: started.workflowCase.id,
      taskKey: step.key,
      round: 1,
      actorAccountId: accountId,
      representedAccountId: accountId,
      delegationId: null,
      action: "approve",
      comment: null,
      decidedAt: c.at,
      nextTask: null,
    })
  return { c, other, task: resolved.task, started, approve }
}

test.each([
  { dueDays: 1, selector: "employee" },
  { dueDays: 1, selector: "responsibility" },
  { dueDays: null, selector: "employee" },
  { dueDays: 1, selector: "distinct" },
])("normal candidates start and approve before deadline: %j", async (scenario) => {
  const { c, other, task, approve } = await startNormalProcedure({
    key: "review",
    name: "Review",
    approvers: [{ type: "employee", employee_code: "REVIEWER_1" }],
    escalation_approvers:
      scenario.selector === "responsibility"
        ? [{ type: "responsibility", responsibility_type: "APPROVE", organization_unit_code: null }]
        : [
            {
              type: "employee",
              employee_code: scenario.selector === "distinct" ? "REVIEWER_2" : "REVIEWER_1",
            },
          ],
    due_days: scenario.dueDays,
    approval_mode: "any",
    condition_mode: "all",
    conditions: [],
    rejection_behavior: "reject",
    allow_delegation: true,
    exclude_prior_deciders: false,
  })
  const expected: Pick<
    (typeof task.candidates)[number],
    "accountId" | "source" | "eligibleFrom"
  >[] = [{ accountId: c.reviewer.accountId, source: "primary", eligibleFrom: null }]
  if (scenario.selector === "distinct") {
    expected.push({ accountId: other.accountId, source: "escalation", eligibleFrom: task.dueAt })
  }
  expect(
    task.candidates.map((candidate) => ({
      accountId: candidate.accountId,
      source: candidate.source,
      eligibleFrom: candidate.eligibleFrom,
    })),
  ).toEqual(expected)
  const approved = await approve(c.reviewer.accountId)
  if (approved instanceof Error) {
    throw approved
  }
  expect(approved.caseStatus).toBe("approved")
})

test("a candidate consolidated from normal and escalation selectors holds a single vote", async () => {
  const { c, other, task, started, approve } = await startNormalProcedure({
    key: "review",
    name: "Review",
    approvers: [
      { type: "employee", employee_code: "REVIEWER_1" },
      { type: "employee", employee_code: "REVIEWER_2" },
    ],
    escalation_approvers: [
      { type: "employee", employee_code: "REVIEWER_1" },
      { type: "responsibility", responsibility_type: "APPROVE", organization_unit_code: null },
    ],
    due_days: 1,
    approval_mode: "all",
    condition_mode: "all",
    conditions: [],
    rejection_behavior: "reject",
    allow_delegation: true,
    exclude_prior_deciders: false,
  })
  expect(task.requiredApprovals).toBe(2)
  expect(task.candidates.map((candidate) => candidate.accountId)).toEqual([
    c.reviewer.accountId,
    other.accountId,
  ])
  const first = await approve(c.reviewer.accountId)
  if (first instanceof Error) {
    throw first
  }
  expect(first.caseStatus).toBe("pending")
  // 段階が開いたままでも、統合した候補の二票目は保存されない。
  expect(await approve(c.reviewer.accountId)).toBeInstanceOf(Error)
  const votes = await new SystemProposals(c.context).listAttestations(started.workflowCase.id)
  if (votes instanceof Error) {
    throw votes
  }
  expect(votes.map((vote) => vote.representedAccountId)).toEqual([c.reviewer.accountId])
  const second = await approve(other.accountId)
  if (second instanceof Error) {
    throw second
  }
  expect(second.caseStatus).toBe("approved")
})

/** 従業員番号を順に名指しする段階。最初の人は申請者で、判断者にはなれない。 */
const named = (indexes: ReadonlyArray<number>): CompanyProcedureStep["approvers"] =>
  indexes.map((index) => ({
    type: "employee",
    employee_code: index === 0 ? "APPLICANT" : `REVIEWER_${index}`,
  }))

const reviewStep: CompanyProcedureStep = {
  key: "review",
  name: "Review",
  approvers: [],
  approval_mode: "any",
  condition_mode: "all",
  conditions: [],
  due_days: null,
  escalation_approvers: [],
  rejection_behavior: "reject",
  allow_delegation: true,
  exclude_prior_deciders: false,
}

test.each([
  { mode: "any", approvers: [1, 2], excluded: [], required: 1, candidates: [1, 2] },
  { mode: "all", approvers: [1, 2, 3], excluded: [], required: 3, candidates: [1, 2, 3] },
  { mode: "minimum", approvers: [1, 2, 3], excluded: [], required: 2, candidates: [1, 2, 3] },
  { mode: "minimum", approvers: [1, 2], excluded: [2], required: null, candidates: [] },
  { mode: "all", approvers: [0, 1], excluded: [], required: 1, candidates: [1] },
  { mode: "all", approvers: [1, 2], excluded: [1], required: 1, candidates: [2] },
  { mode: "any", approvers: [0], excluded: [], required: null, candidates: [] },
] as const)(
  "必要な人数は、申請者と外す人を除いた候補から決め、足りなければ段階を開かない: %j",
  async (scenario) => {
    const c = await createProcedureCandidatesTestContext()
    const step: CompanyProcedureStep = {
      ...reviewStep,
      approvers: named(scenario.approvers),
      approval_mode: scenario.mode,
      ...(scenario.mode === "minimum" ? { minimum_approvals: 2 } : {}),
    }
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles: [],
      workflow: { version: 1, steps: [step] },
    })
    if (policy instanceof Error) {
      throw policy
    }
    const resolved = await resolveFirstTask(
      c,
      policy,
      new Set(scenario.excluded.map((index) => c.people[index]!.employeeId)),
    )

    if (scenario.required === null) {
      expect(resolved).toMatchObject({ name: "UnresolvableWorkflowStepError", stepKey: "review" })
      return
    }
    if (resolved === null || resolved instanceof Error) {
      throw resolved ?? new Error("task missing")
    }
    expect(resolved.task.requiredApprovals).toBe(scenario.required)
    expect(resolved.task.candidates.map((candidate) => candidate.accountId)).toEqual(
      scenario.candidates.map((index) => c.people[index]!.accountId),
    )
  },
)

test("名指しした従業員のアカウントが人のものでなければ、候補にしない", async () => {
  const c = await createProcedureCandidatesTestContext()
  await c.database
    .prepare(
      "UPDATE system_principals SET kind = 'agent', revision = revision + 1 WHERE account_id = ?1",
    )
    .bind(c.reviewer.accountId)
    .run()
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [{ ...reviewStep, approvers: named([1, 2]), approval_mode: "all" }],
    },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const resolved = await resolveFirstTask(c, policy)
  if (resolved === null || resolved instanceof Error) {
    throw resolved ?? new Error("task missing")
  }

  expect(resolved.task.requiredApprovals).toBe(1)
  expect(resolved.task.candidates.map((candidate) => candidate.accountId)).toEqual([
    c.people[2]!.accountId,
  ])
})

test("代理を許さないことと、判断から外す人のアカウントを、段階に残す", async () => {
  const c = await createProcedureCandidatesTestContext()
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [{ ...reviewStep, approvers: named([1]), allow_delegation: false }],
    },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const resolved = await resolveFirstTask(c, policy, new Set([c.people[2]!.employeeId]))
  if (resolved === null || resolved instanceof Error) {
    throw resolved ?? new Error("task missing")
  }

  expect(resolved.task.delegationPolicy).toBe("forbidden")
  expect(new Set(resolved.task.excludedAccountIds)).toEqual(
    new Set([c.creator.accountId, c.people[2]!.accountId]),
  )
})

test("期限を過ぎてから加わる判断者の資格は、期限になるまで認めない", async () => {
  const c = await createProcedureCandidatesTestContext()
  const dueAt = new Date(c.at.getTime() + 1000)
  const isQualified = (index: number, decidedAt: Date, excluded: ReadonlyArray<number> = []) =>
    new RevalidateCompanyProcedureAuthority(c.context).execute({
      step: {
        ...reviewStep,
        approvers: named([1]),
        escalation_approvers: named([2]),
        due_days: 1,
      },
      task: { ...anyOneTask, openedAt: c.at, dueAt },
      payload: {},
      representedAccountId: c.people[index]!.accountId,
      authoritySubject: {
        employeeId: c.creator.employeeId,
        departmentCode: null,
        excludedEmployeeIds: new Set(excluded.map((each) => c.people[each]!.employeeId)),
      },
      decidedAt,
    })

  expect(await isQualified(1, c.at)).toBe(true)
  expect(await isQualified(2, c.at)).toBe(false)
  expect(await isQualified(1, dueAt)).toBe(true)
  expect(await isQualified(2, dueAt)).toBe(true)
  expect(await isQualified(2, dueAt, [2])).toBe(false)
  expect(await isQualified(3, dueAt)).toBe(false)
})
