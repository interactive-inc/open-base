import { createContext } from "@open-base/core/lib/database/create-context"
import { describe, expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { RevalidatePersonnelActionExecutionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/revalidate-personnel-action-execution.adapter"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-company-governance-task.adapter"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { StartSystemProcedure } from "@open-base/core/system/workflow/interface/operations/start-system-procedure"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/approve-system-task"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { DecisionTaskService } from "@open-base/core/system/workflow/domain/services/decision-task.service"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const decisionTaskService = new DecisionTaskService()

async function createFixture(delegated = false, reassigned = false) {
  const c = await createGovernanceTaskTestContext()
  const assignment = c.resources.find((resource) => resource.type === "responsibility-assignment")
  const responsibility = c.resources.find((resource) => resource.type === "responsibility")
  const target = c.people[1]
  const first = c.people[2]
  const last = c.people[3]
  if (
    assignment === undefined ||
    responsibility === undefined ||
    target === undefined ||
    first === undefined ||
    last === undefined
  ) {
    throw new Error("execution fixture is missing")
  }
  const firstAssignment = {
    ...assignment,
    revision: 2,
    attributes: {
      ...assignment.attributes,
      holderType: "employee",
      holderId: first.employeeId,
      authorityScopeId: null,
      delegationAllowed: true,
    },
  }
  await c.write([
    firstAssignment,
    {
      ...responsibility,
      id: "responsibility:final",
      attributes: { code: "FINAL", officialName: "Final approval" },
    },
    {
      ...assignment,
      id: "assignment:final",
      attributes: {
        ...assignment.attributes,
        responsibilityId: "responsibility:final",
        holderType: "employee",
        holderId: last.employeeId,
        authorityScopeId: null,
      },
    },
  ])
  const steps: CompanyProcedureStep[] = ["APPROVE", "FINAL"].map((code) => ({
    ...c.step,
    key: code,
    governance_authority: {
      organization_id: CompanyOrganizationIdValue.DEFAULT,
      responsibility_code: code,
      scope: null,
    },
  }))
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: { version: 1, steps },
  })
  if (policy instanceof Error) {
    throw policy
  }
  const definition = ProcedureDefinitionEntity.create({
    key: "personnel_action_request",
    revision: 1,
    title: "Personnel request",
    category: "company",
    description: null,
    inputSchema: { fields: [] },
    decisionPolicy: { ...policy },
    completionOperationKey: "company.personnel-action.apply",
    createdByAccountId: c.creator.accountId,
    createdAt: c.at,
  })
  if (definition instanceof Error) {
    throw definition
  }
  const published = await new SystemProcedureRepository(c.context).publish({}, definition, 0)
  if (published !== true) {
    throw published
  }
  const action: PersonnelActionRequestRecord["action"] = {
    kind: "leave_started",
    employeeCode: "SUBJECT",
    eventOn: assignment.effectiveFrom,
  }
  const resolved = []
  for (const step of steps) {
    const task = await new ResolveCompanyGovernanceTaskAdapter(c.context).resolve({
      step,
      payload: action,
      subjectEmployeeId: target.employeeId,
      excludedEmployeeIds: new Set([target.employeeId, c.creator.employeeId]),
      openedAt: c.at,
      dueAt: null,
      resolvedAt: c.at,
    })
    if (task instanceof Error) {
      throw task
    }
    resolved.push(task.task)
  }
  const firstTask = resolved[0]
  const finalTask = resolved[1]
  if (firstTask === undefined || finalTask === undefined) {
    throw new Error("execution tasks are missing")
  }
  const writer = new SystemWorkflow(c.context).withGuards({})
  const started = await new StartSystemProcedure(createContext(c.database), { writer }).execute({
    seriesId: crypto.randomUUID(),
    version: 1,
    procedureKey: definition.key,
    procedureRevision: 1,
    body: action,
    createdByAccountId: c.creator.accountId,
    supersedesProposalId: null,
    createdAt: c.at,
    firstTask,
  })
  if (started instanceof Error) {
    throw started
  }
  const next = decisionTaskService.create({
    task: finalTask,
    caseId: started.workflowCase.id,
    createdByAccountId: c.creator.accountId,
    proposalDigest: started.proposal.digest,
  })
  if (next instanceof Error) {
    throw next
  }
  if (delegated) {
    await c.database
      .prepare(`INSERT INTO system_delegations
      (id, delegator_account_id, delegate_account_id, scope_context, scope_kind, scope_id, scope_version,
       starts_at, ends_at, created_at, revoked_at)
      VALUES ('31d1558e-cfb2-420b-8201-a3ba4e6b1f45', ?1, ?2, NULL, NULL, NULL, NULL, ?3, ?4, ?3, NULL)`)
      .bind(first.accountId, last.accountId, c.at.getTime(), c.at.getTime() + 60_000)
      .run()
  }
  if (reassigned) {
    const replacement = decisionTaskService.create({
      task: firstTask,
      caseId: started.workflowCase.id,
      createdByAccountId: c.creator.accountId,
      proposalDigest: started.proposal.digest,
      round: 2,
    })
    if (replacement instanceof Error) {
      throw replacement
    }
    expect(
      await writer.reassign({
        caseId: started.workflowCase.id,
        taskKey: firstTask.key,
        round: 1,
        reassignedAt: c.at,
        replacement,
      }),
    ).toBe(true)
  }
  for (const task of [firstTask, finalTask]) {
    const represented = task.key === firstTask.key ? first : last
    const approved = await new ApproveSystemTask(createContext(c.database), { writer }).execute({
      caseId: started.workflowCase.id,
      taskKey: task.key,
      round: reassigned && task.key === firstTask.key ? 2 : 1,
      actorAccountId: delegated ? last.accountId : represented.accountId,
      representedAccountId: represented.accountId,
      delegationId:
        delegated && represented === first ? "31d1558e-cfb2-420b-8201-a3ba4e6b1f45" : null,
      proposalDigest: started.proposal.digest,
      comment: null,
      decidedAt: c.at,
      nextTask: task.key === firstTask.key ? next : null,
    })
    if (approved instanceof Error) {
      throw approved
    }
  }
  const request: PersonnelActionRequestRecord = {
    id: crypto.randomUUID(),
    applicationId: started.number,
    systemProposalSeriesId: started.proposal.seriesId,
    systemCaseId: started.workflowCase.id,
    proposalDigest: started.proposal.digest,
    targetEmployeeId: target.employeeId,
    targetEmployeeCode: "SUBJECT",
    targetEmployeeName: "Subject",
    targetDepartmentCode: null,
    kind: action.kind,
    action,
    payloadFingerprint: "execution-test",
    requestedByEmployeeId: c.creator.employeeId,
    requestedByEmployeeCode: "CREATOR",
    requestedByEmployeeName: "Creator",
    baseEmployeeRevision: 1,
    baseCompanyRevision: null,
    baseOrganizationRevision: null,
    status: "approved",
    currentStep: null,
    createdAt: c.at.getTime(),
    appliedActionId: null,
    withdrawnAt: null,
  }
  const session: CompanyPersonnelSession = {
    accountId: last.accountId,
    employeeId: last.employeeId,
    hasPermission: () => false,
  }
  return {
    ...c,
    firstAssignment,
    request,
    session,
    validator: new RevalidatePersonnelActionExecutionAdapter(c.context),
  }
}

describe("人事発令の全段階の実行資格", () => {
  test("承認者のPrincipalが欠落した場合は、保存済みの承認を人事実行へ使用しない", async () => {
    const c = await createFixture()
    const input = { request: c.request, session: c.session, executedAt: c.at }
    const valid = await c.validator.prepare(input)
    if (valid instanceof Error) {
      throw valid
    }
    await c.database
      .prepare("DELETE FROM system_principals WHERE account_id = ?1")
      .bind(c.session.accountId)
      .run()
    const saved = await c.database.batch([...valid]).then(
      () => null,
      (cause: unknown) => cause,
    )
    expect(saved).toBeInstanceOf(Error)
    expect(await c.validator.prepare(input)).toBeInstanceOf(CompanyForbiddenError)
  })
  test.each([false, true])(
    "全段階の有効な承認を受け付け、最終段階以外の失効も拒否する: delegation=%s",
    async (delegated) => {
      const c = await createFixture(delegated)
      const input = { request: c.request, session: c.session, executedAt: c.at }
      const valid = await c.validator.prepare(input)
      if (valid instanceof Error) {
        throw valid
      }
      await c.database.batch([...valid])
      if (delegated) {
        await c.database
          .prepare(
            "UPDATE system_delegations SET revoked_at = ?1 WHERE id = '31d1558e-cfb2-420b-8201-a3ba4e6b1f45'",
          )
          .bind(c.at.getTime())
          .run()
      } else {
        await c.write([{ ...c.firstAssignment, revision: 3, state: "void" }])
      }
      const conflict = await c.database.batch([...valid]).then(
        () => null,
        (cause: unknown) => cause,
      )
      expect(conflict).toBeInstanceOf(Error)
      expect(await c.validator.prepare(input)).toBeInstanceOf(CompanyForbiddenError)
    },
  )

  test("途中の段階の判断者を付け替えた申請も、全段階の承認で実行できる", async () => {
    const c = await createFixture(false, true)

    expect(
      await c.validator.prepare({ request: c.request, session: c.session, executedAt: c.at }),
    ).toHaveLength(2)
  })

  test("同時の実行が先に確定して資格を確かめられなくなったら、権限の不足ではなく競合を返す", async () => {
    const c = await createFixture()
    await c.database
      .prepare(
        `INSERT INTO company_personnel_actions
           (id, employee_id, kind, event_on, recorded_at, source_type, source_application_id, operation_id,
            payload_fingerprint, summary_json)
         VALUES (?1, ?2, 'leave_started', ?3, 1, 'application', ?4, ?5, ?6, ?7)`,
      )
      .bind(
        crypto.randomUUID(),
        c.request.targetEmployeeId,
        c.firstAssignment.effectiveFrom,
        c.request.applicationId,
        `application:${c.request.applicationId}`,
        "a".repeat(64),
        JSON.stringify({
          kind: "leave_started",
          eventOn: c.firstAssignment.effectiveFrom,
          status: "leave",
        }),
      )
      .run()
    await c.write([{ ...c.firstAssignment, revision: 3, state: "void" }])

    expect(
      await c.validator.prepare({ request: c.request, session: c.session, executedAt: c.at }),
    ).toMatchObject({ name: "CompanyConflictError", code: "already_decided" })
  })

  test("資格を確かめる途中で組織の版が進んだら、権限の不足ではなく競合を返す", async () => {
    const c = await createFixture()
    await c.database.batch([
      c.database.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
      c.database.prepare(
        `UPDATE system_procedure_definition_revisions
         SET decision_policy_json = json_set(
           json_remove(decision_policy_json, '$.workflow.steps[0].governance_authority'),
           '$.workflow.steps[0].approvers', json('[{"type":"direct_manager"}]'))`,
      ),
    ])
    const database = interruptLocalD1(
      c.database,
      /^\s*SELECT\s+revision\s+FROM\s+company_organizations/,
      () => c.write([{ ...c.firstAssignment, revision: 3, state: "void" }]),
    )
    const validator = new RevalidatePersonnelActionExecutionAdapter({
      ...c.context,
      env: { ...c.context.env, DB: database },
    })

    expect(
      await validator.prepare({ request: c.request, session: c.session, executedAt: c.at }),
    ).toMatchObject({ name: "CompanyConflictError", code: "organization_revision_conflict" })
  })

  test("承認対象と違う内容・digest・Case・seriesは実行しない", async () => {
    const c = await createFixture()
    const requests = [
      { ...c.request, action: { ...c.request.action, employeeCode: "ANOTHER" } },
      { ...c.request, proposalDigest: "0".repeat(64) },
      { ...c.request, systemCaseId: "another-case" },
      { ...c.request, systemProposalSeriesId: "another-series" },
    ]
    for (const request of requests) {
      expect(
        await c.validator.prepare({ request, session: c.session, executedAt: c.at }),
      ).toBeInstanceOf(CompanyForbiddenError)
    }
  })
})
