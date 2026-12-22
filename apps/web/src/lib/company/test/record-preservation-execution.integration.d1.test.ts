import { createContext } from "@open-base/core/lib/database/create-context"
import { createProcedureCandidatesTestContext } from "@/lib/company/test/procedure-candidates.test-support"
import { UnresolvableWorkflowStepError } from "@open-base/core/company/organization/domain/errors"
import type {
  ApplicationWorkflowStep,
  WorkflowApproverSelector,
} from "@open-base/core/company/organization/lib/company-procedure-workflow"
import { SystemD1ProposalAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-proposal.adapter"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { testAccountId, testLiteralId } from "@system/test/system-test-id.test-support"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@/lib/company/test/governance-task.test-support"
import { RevalidateRecordPreservationExecutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/revalidate-record-preservation-execution.adapter"
import { ResolveCompanyRecordTask } from "@open-base/core/company/organization/interface/queries/resolve-company-record-task"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"
import {
  StartSystemProcedure,
  type StartSystemProcedureCommand,
} from "@open-base/core/system/workflow/application/workflow/start-system-procedure"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/workflow/approve-system-task"
import { SystemD1WorkflowAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-workflow.adapter"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

test.each(["approver", "service"])(
  "record preservation revalidates Company approval independently of executor: %s",
  async (executorKind) => {
    const c = await createGovernanceTaskTestContext()
    const reviewer = c.people[1]
    const assignment = c.resources.find((resource) => resource.type === "responsibility-assignment")
    if (reviewer === undefined || assignment === undefined) {
      throw new Error("missing reviewer fixture")
    }
    const executorAccountId =
      executorKind === "service"
        ? zAccountId.parse("3c9d7e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f")
        : reviewer.accountId
    if (executorKind === "service") {
      await c.database
        .prepare(
          "INSERT INTO system_accounts(id,status,created_at,updated_at) VALUES (?1,'active',0,0)",
        )
        .bind(executorAccountId)
        .run()
      await c.database
        .prepare(
          "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES ('7b6f98fd-b1b2-4d49-9243-abe80daa23d1',?1,'service','Archive service',1,0,0)",
        )
        .bind(executorAccountId)
        .run()
    }
    const assigned = {
      ...assignment,
      revision: 2,
      attributes: {
        ...assignment.attributes,
        holderType: "employee",
        holderId: reviewer.employeeId,
        authorityScopeId: null,
      },
    }
    await c.write([assigned])
    const step: ApplicationWorkflowStep = {
      ...c.step,
      governance_authority: {
        organization_id: COMPANY_DEFAULT_ORGANIZATION_ID,
        responsibility_code: "APPROVE",
        scope: null,
      },
    }
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles: [],
      workflow: { version: 1, steps: [step] },
    })
    if (policy instanceof Error) {
      throw policy
    }
    const definition = ProcedureDefinitionEntity.create({
      key: "record-preservation",
      revision: 1,
      title: "Preserve original records",
      category: "system",
      description: null,
      inputSchema: { fields: [] },
      decisionPolicy: { ...policy },
      completionOperationKey: "system.record.preserve",
      createdByAccountId: c.creator.accountId,
      createdAt: c.at,
    })
    if (definition instanceof Error) {
      throw definition
    }
    const proposal = await RecordPreservationProposalValue.restore({
      version: 1,
      operation: "system.record.preserve",
      recordId: crypto.randomUUID(),
      source: {
        sourceNamespace: "sample-source",
        ownerContext: "sample-records",
        recordKind: "record",
        recordId: "original-1",
        formatId: "sample-record",
        formatVersion: 1,
        sourceRevision: null,
        sourceRecordedAt: null,
        capturedAt: c.at.toISOString(),
        contentDigest: "a".repeat(64),
      },
      actorAccountId: executorAccountId,
      reason: "Preserve original",
      attachmentId: crypto.randomUUID(),
      attachmentDigest: "b".repeat(64),
      sourceAuthorizationRef: {
        context: "sample-records",
        kind: "export-grant",
        id: "grant-1",
        version: "1",
      },
      preservation: {
        id: crypto.randomUUID(),
        kind: "hold",
        retainUntil: null,
        reason: "Preserve original",
      },
      disclosure: {
        id: crypto.randomUUID(),
        revision: 1,
        reason: "Restricted archive",
        grants: [],
      },
    })
    if (proposal instanceof Error) {
      throw proposal
    }
    const body = JSON.parse(proposal.canonical.toString())
    const taskAdapter = new ResolveCompanyRecordTask(c.context)
    const taskInput = {
      procedureKey: definition.key,
      proposal,
      applicantAccountId: c.creator.accountId,
      at: c.at,
    }
    expect(await taskAdapter.execute(taskInput)).toBeInstanceOf(Error)
    const published = await new SystemProcedureRepository(c.context).publish({}, definition, 0)
    if (published !== true) {
      throw published
    }
    expect(await taskAdapter.execute({ ...taskInput, at: new Date(NaN) })).toBeInstanceOf(Error)
    const unrelated = ProcedureDefinitionEntity.create({
      key: "unrelated-procedure",
      revision: 1,
      title: "Unrelated procedure",
      category: "system",
      description: null,
      inputSchema: { fields: [] },
      decisionPolicy: { ...policy },
      completionOperationKey: null,
      createdByAccountId: c.creator.accountId,
      createdAt: c.at,
    })
    if (unrelated instanceof Error) {
      throw unrelated
    }
    const unrelatedPublished = await new SystemProcedureRepository(c.context).publish(
      {},
      unrelated,
      0,
    )
    if (unrelatedPublished !== true) {
      throw unrelatedPublished
    }
    expect(await taskAdapter.execute({ ...taskInput, procedureKey: unrelated.key })).toBeInstanceOf(
      Error,
    )
    expect(
      await taskAdapter.execute({
        ...taskInput,
        applicantAccountId: zAccountId.parse(testAccountId("unlinked-applicant")),
      }),
    ).toBeInstanceOf(Error)
    const hiddenDatabaseContext = {
      ...c.context,
      env: Object.defineProperty({ ...c.context.env }, "DB", {
        value: c.database,
        enumerable: false,
      }),
    }
    expect(
      await new ResolveCompanyRecordTask(hiddenDatabaseContext).execute(taskInput),
    ).not.toBeInstanceOf(Error)
    const preparedTask = await taskAdapter.execute(taskInput)
    if (preparedTask instanceof Error) {
      throw preparedTask
    }
    expect(preparedTask.applicant.id).toBe(c.creator.employeeId)
    const resolved = preparedTask.resolved
    expect(
      await c.database
        .batch([
          c.database
            .prepare("UPDATE company_employees SET employee_code='CHANGED' WHERE id=?1")
            .bind(c.creator.employeeId),
          ...resolved.guards,
        ])
        .catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
    expect(preparedTask.definition.completionOperationKey).toBe("system.record.preserve")
    expect(resolved.task.candidates.map((candidate) => candidate.accountId)).toEqual([
      reviewer.accountId,
    ])
    const writer = new SystemD1WorkflowAdapter(hiddenDatabaseContext).withGuards({
      ...c.context,
      startGuards: resolved.guards,
    })
    const startCommand: StartSystemProcedureCommand = {
      seriesId: crypto.randomUUID(),
      version: 1,
      procedureKey: definition.key,
      procedureRevision: 1,
      body,
      createdByAccountId: c.creator.accountId,
      supersedesProposalId: null,
      createdAt: c.at,
      firstTask: resolved.task,
      subject: { context: "system", kind: "record-preservation", id: body.recordId, version: "1" },
    }
    const started = await new StartSystemProcedure(hiddenDatabaseContext, { writer }).execute(
      startCommand,
    )
    if (started instanceof Error) {
      throw started
    }
    const query = new SystemD1ProposalAdapter(hiddenDatabaseContext).withVisibility({
      ...c.context,
      visibleCompletionOperationKeys: ["system.record.preserve"],
    })
    const lookup = {
      seriesId: started.proposal.seriesId,
      version: 1,
      creatorAccountId: c.creator.accountId,
    }
    const replay = await query.findBySeriesVersion(lookup)
    if (replay instanceof Error || replay === null) {
      throw new Error("missing submitted proposal")
    }
    expect(replay.number).toBe(started.number)
    expect(replay.digest).toBe(started.proposal.digest)
    const replayIntent = await RecordPreservationProposalValue.restore(JSON.parse(replay.bodyJson))
    if (replayIntent instanceof Error) {
      throw replayIntent
    }
    const originalRequest = {
      reason: body.reason,
      preservation: {
        kind: body.preservation.kind,
        retainUntil: body.preservation.retainUntil,
        reason: body.preservation.reason,
      },
      disclosure: { reason: body.disclosure.reason, grants: body.disclosure.grants },
    }
    expect(replayIntent.matchesRequest(originalRequest)).toBe(true)
    expect(replayIntent.matchesRequest({ ...originalRequest, reason: "Changed on retry" })).toBe(
      false,
    )
    expect(
      await query.findBySeriesVersion({ ...lookup, creatorAccountId: reviewer.accountId }),
    ).toBeNull()
    expect(await query.findBySeriesVersion({ ...lookup, version: 2 })).toBeNull()
    expect(await query.findBySeriesVersion({ ...lookup, version: 0 })).toBeInstanceOf(Error)
    expect(
      await new SystemD1ProposalAdapter(hiddenDatabaseContext).findBySeriesVersion(
        {
          ...c.context,
          visibleCompletionOperationKeys: [null],
        },
        lookup,
      ),
    ).toBeNull()
    const validator = new RevalidateRecordPreservationExecutionAdapter(c.context)
    const input = {
      applicationId: started.number,
      caseId: started.workflowCase.id,
      seriesId: started.proposal.seriesId,
      proposal,
      executorAccountId,
      executedAt: c.at,
    }
    expect(await validator.prepare(input)).toBeInstanceOf(Error)
    const approved = await new ApproveSystemTask(hiddenDatabaseContext, { writer }).execute({
      caseId: started.workflowCase.id,
      taskKey: step.key,
      round: 1,
      actorAccountId: reviewer.accountId,
      representedAccountId: reviewer.accountId,
      delegationId: null,
      proposalDigest: started.proposal.digest,
      comment: null,
      decidedAt: c.at,
      nextTask: null,
    })
    if (approved instanceof Error) {
      throw approved
    }
    const guards = await validator.prepare(input)
    if (guards instanceof Error) {
      throw guards
    }
    await c.database.batch([...guards])
    const changed = await RecordPreservationProposalValue.restore({
      ...body,
      reason: "Different request",
    })
    if (changed instanceof Error) {
      throw changed
    }
    expect(await validator.prepare({ ...input, proposal: changed })).toBeInstanceOf(Error)
    expect(
      await validator.prepare({ ...input, caseId: testLiteralId("other-case") }),
    ).toBeInstanceOf(Error)
    await c.write([{ ...assigned, revision: 3, state: "void" }])
    expect(await c.database.batch([...guards]).catch((cause: unknown) => cause)).toBeInstanceOf(
      Error,
    )
    expect(await validator.prepare(input)).toBeInstanceOf(Error)
    expect(await taskAdapter.execute(taskInput)).toBeInstanceOf(Error)
    const countSql = `SELECT
      (SELECT count(*) FROM system_proposals) AS proposals,
      (SELECT count(*) FROM system_cases) AS cases,
      (SELECT count(*) FROM system_decision_tasks) AS tasks`
    const beforeFailedStart = await c.database
      .prepare(countSql)
      .first<Readonly<Record<string, number>>>()
    expect(
      await new StartSystemProcedure(hiddenDatabaseContext, { writer }).execute({
        ...startCommand,
        seriesId: crypto.randomUUID(),
      }),
    ).toBeInstanceOf(Error)
    expect(await c.database.prepare(countSql).first<Readonly<Record<string, number>>>()).toEqual(
      beforeFailedStart,
    )
    expect(
      await c.database.batch([...resolved.guards]).catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
  },
)

test.each([
  { mode: "any", minimum: undefined, reviewer: true, expected: 1, selector: "employee" },
  { mode: "any", minimum: undefined, reviewer: true, expected: 1, selector: "responsibility" },
  { mode: "any", minimum: undefined, reviewer: true, expected: 1, selector: "nonapplicant" },
  { mode: "all", minimum: undefined, reviewer: true, expected: 1 },
  { mode: "minimum", minimum: 1, reviewer: true, expected: 1 },
  { mode: "minimum", minimum: 2, reviewer: true, expected: null },
  { mode: "any", minimum: undefined, reviewer: false, expected: null },
  { mode: "all", minimum: undefined, reviewer: false, expected: null },
  { mode: "minimum", minimum: 1, reviewer: false, expected: null },
])(
  "normal record preservation excludes overlapping applicant before quorum: %j",
  async (scenario) => {
    const c = await createProcedureCandidatesTestContext()
    const mode = scenario.mode
    if (mode !== "any" && mode !== "all" && mode !== "minimum") {
      throw new Error("invalid approval mode")
    }
    const applicant: WorkflowApproverSelector = { type: "employee", employee_code: "APPLICANT" }
    const reviewer: WorkflowApproverSelector = { type: "employee", employee_code: "REVIEWER_1" }
    const selectors: Pick<ApplicationWorkflowStep, "approvers" | "escalation_approvers"> =
      scenario.selector === "responsibility"
        ? {
            approvers: [
              {
                type: "responsibility",
                responsibility_type: "APPROVE",
                organization_unit_code: null,
              },
            ],
            escalation_approvers: [applicant, reviewer],
          }
        : scenario.selector === "nonapplicant"
          ? { approvers: [reviewer], escalation_approvers: [] }
          : {
              approvers: scenario.reviewer ? [applicant, reviewer] : [applicant],
              escalation_approvers: [applicant, reviewer],
            }
    const step: ApplicationWorkflowStep = {
      key: "review",
      name: "Review",
      ...selectors,
      due_days: 1,
      approval_mode: mode,
      ...(scenario.minimum === undefined ? {} : { minimum_approvals: scenario.minimum }),
      condition_mode: "all",
      conditions: [],
      rejection_behavior: "reject",
      allow_delegation: true,
    }
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles: [],
      workflow: { version: 1, steps: [step] },
    })
    if (policy instanceof Error) {
      throw policy
    }
    const definition = ProcedureDefinitionEntity.create({
      key: "record-preservation",
      revision: 1,
      title: "Preserve records",
      category: "system",
      description: null,
      inputSchema: { fields: [] },
      decisionPolicy: { ...policy },
      completionOperationKey: "system.record.preserve",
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
    const executorAccountId = c.creator.accountId
    const proposal = await RecordPreservationProposalValue.restore({
      version: 1,
      operation: "system.record.preserve",
      recordId: crypto.randomUUID(),
      source: {
        sourceNamespace: "sample-source",
        ownerContext: "sample-records",
        recordKind: "record",
        recordId: "original-1",
        formatId: "sample-record",
        formatVersion: 1,
        sourceRevision: null,
        sourceRecordedAt: null,
        capturedAt: c.at.toISOString(),
        contentDigest: "a".repeat(64),
      },
      actorAccountId: executorAccountId,
      reason: "Preserve original",
      attachmentId: crypto.randomUUID(),
      attachmentDigest: "b".repeat(64),
      sourceAuthorizationRef: {
        context: "sample-records",
        kind: "export-grant",
        id: "grant-1",
        version: "1",
      },
      preservation: {
        id: crypto.randomUUID(),
        kind: "hold",
        retainUntil: null,
        reason: "Preserve original",
      },
      disclosure: {
        id: crypto.randomUUID(),
        revision: 1,
        reason: "Restricted archive",
        grants: [],
      },
    })
    if (proposal instanceof Error) {
      throw proposal
    }

    const prepared = await new ResolveCompanyRecordTask(c.context).execute({
      procedureKey: definition.key,
      proposal,
      applicantAccountId: c.creator.accountId,
      at: c.at,
    })
    if (scenario.expected === null) {
      expect(prepared).toBeInstanceOf(UnresolvableWorkflowStepError)
      return
    }
    if (prepared instanceof Error) {
      throw prepared
    }
    expect(prepared.resolved.task.requiredApprovals).toBe(scenario.expected)
    expect(prepared.resolved.task.candidates.map((candidate) => candidate.accountId)).toEqual([
      c.reviewer.accountId,
    ])
    const writer = new SystemD1WorkflowAdapter(createContext(c.database)).withGuards({
      ...c.context,
      startGuards: prepared.resolved.guards,
    })
    const started = await new StartSystemProcedure(createContext(c.database), { writer }).execute({
      seriesId: crypto.randomUUID(),
      version: 1,
      procedureKey: definition.key,
      procedureRevision: 1,
      body: JSON.parse(proposal.canonical.toString()),
      createdByAccountId: c.creator.accountId,
      supersedesProposalId: null,
      createdAt: c.at,
      firstTask: prepared.resolved.task,
      subject: {
        context: "system",
        kind: "record-preservation",
        id: JSON.parse(proposal.canonical.toString()).recordId,
        version: "1",
      },
    })
    if (started instanceof Error) {
      throw started
    }
    const approve = (accountId: typeof c.creator.accountId) =>
      new ApproveSystemTask(createContext(c.database), { writer }).execute({
        caseId: started.workflowCase.id,
        taskKey: step.key,
        round: 1,
        actorAccountId: accountId,
        representedAccountId: accountId,
        delegationId: null,
        proposalDigest: started.proposal.digest,
        comment: null,
        decidedAt: c.at,
        nextTask: null,
      })
    // 申請者の自己承認は拒否されたまま、残った承認者だけで手続が進む。
    expect(await approve(c.creator.accountId)).toBeInstanceOf(Error)
    const approved = await approve(c.reviewer.accountId)
    if (approved instanceof Error) {
      throw approved
    }
    expect(approved.caseStatus).toBe("approved")
  },
)
