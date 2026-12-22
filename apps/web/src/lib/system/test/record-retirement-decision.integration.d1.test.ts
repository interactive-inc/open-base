import { createContext } from "@open-base/core/lib/database/create-context"
import { sql } from "drizzle-orm"
import { captureMethod } from "@tests/capture-method"
import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { SystemTaskApprovalGuardAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-task-approval-guard.adapter"
import { afterEach, expect, vi, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { createRetirementDecisionProposal } from "@system/test/create-retirement-decision-proposal.test-support"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"
import { DecideRecordRetirementAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/decide-record-retirement.adapter"
import { VerifyRecordRetirementRetentionAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-retention.adapter"
import { VerifyRecordRetirementSourceAttachmentsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-source-attachments.adapter"
import { VerifyRecordRetirementStorageKeysAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-record-retirement-storage-keys.adapter"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { SystemD1WorkflowAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-workflow.adapter"
import { SystemD1ProposalAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-proposal.adapter"
import { StartSystemProcedure } from "@open-base/core/system/workflow/application/workflow/start-system-procedure"
import { ApproveSystemTask } from "@open-base/core/system/workflow/application/workflow/approve-system-task"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

const restores: Array<() => void> = []
afterEach(() => {
  for (const restore of restores.splice(0).reverse()) {
    restore()
  }
})

async function fixture() {
  const schema = [
    "system-integration",
    "system-core",
    "system-principal",
    "system-workflow",
    "system-decision-policy",
    "system-procedure",
    "system-procedure-delegation",
  ]
    .map((name) => readSchemaSql(`${name}.sql`))
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const input = await createRetirementDecisionProposal()
  const value = await RecordRetirementProposalValue.create(input)
  if (value instanceof Error) {
    throw value
  }
  const at = new Date()
  const voters = Array.from({ length: 3 }, () => zAccountId.parse(crypto.randomUUID()))
  const applicant = zAccountId.parse(input.actorAccountId)
  for (const accountId of [applicant, ...voters]) {
    await db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,0,0)",
      )
      .bind(accountId)
      .run()
    await db
      .prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?1,?2,'human','Reviewer',1,0,0)",
      )
      .bind(crypto.randomUUID(), accountId)
      .run()
  }
  await db.exec(
    `INSERT INTO system_procedure_definitions(key,current_revision,status,created_at,updated_at) VALUES ('retire',1,'active',0,0)`,
  )
  await db
    .prepare(
      `INSERT INTO system_procedure_definition_revisions(procedure_key,revision,title,category,input_schema_json,decision_policy_json,completion_operation_key,created_by_account_id,created_at) VALUES ('retire',1,'Retire','records','{}','{}','system.record.retire',?1,0)`,
    )
    .bind(applicant)
    .run()
  await db.exec("INSERT INTO system_procedure_numbers(procedure_key) VALUES ('retire')")
  const context = { env: { DB: db }, var: { now: () => at } }
  const started = await new StartSystemProcedure(createContext(db), {
    writer: new SystemD1WorkflowAdapter(createContext(context.env.DB)).withGuards({}),
  }).execute({
    seriesId: crypto.randomUUID(),
    version: 1,
    procedureKey: "retire",
    procedureRevision: 1,
    body: JSON.parse(value.canonical.toString()),
    createdByAccountId: applicant,
    supersedesProposalId: null,
    createdAt: at,
    firstTask: {
      key: "review",
      requiredApprovals: 2,
      requiredParticipants: 3,
      negativeDecisionRule: "approval-impossible",
      openedAt: at,
      dueAt: null,
      candidates: voters.map((accountId) => ({
        accountId,
        source: "primary",
        evidenceContext: "example",
        evidenceKind: "reviewer",
        evidenceId: accountId,
        evidenceVersion: "1",
        eligibilityDigest: value.digest.toString(),
        eligibleFrom: null,
        resolvedAt: at,
      })),
      excludedAccountIds: [],
    },
  })
  if (started instanceof Error) {
    throw started
  }
  const query = new SystemD1ProposalAdapter(createContext(context.env.DB)).withVisibility({})
  const command = (accountId: typeof applicant) => ({
    caseId: started.workflowCase.id,
    taskKey: "review",
    round: 1,
    actorAccountId: accountId,
    representedAccountId: accountId,
    delegationId: null,
    proposalDigest: started.proposal.digest,
    nextTask: null,
    comment: null,
    decidedAt: at,
  })
  const approve = async (index: number) => {
    const voter = voters[index]
    if (voter === undefined) {
      throw new Error("voter missing")
    }
    return new ApproveSystemTask(createContext(db), {
      writer: new SystemD1WorkflowAdapter(createContext(context.env.DB)).withGuards({}),
    }).execute(command(voter))
  }
  const auth = vi.spyOn(AuthorizeSystemRead.prototype, "execute").mockResolvedValue({
    principalId: null,
    permissionKeys: new Set(["system:procedure:read"]),
    assertions: () => [db.prepare("SELECT 1")],
  })
  const read = vi
    .spyOn(RequireSystemCaseAccess.prototype, "prepare")
    .mockResolvedValue(() => db.prepare("SELECT 1"))
  restores.push(
    () => auth.mockRestore(),
    () => read.mockRestore(),
  )
  const reject = async (beforeSave?: () => Promise<void>) => {
    const voter = voters[2]
    if (voter === undefined) {
      throw new Error("voter missing")
    }
    if (beforeSave !== undefined) {
      const original = captureMethod(SystemD1WorkflowAdapter.prototype, "decide")
      const saving = vi
        .spyOn(SystemD1WorkflowAdapter.prototype, "decide")
        .mockImplementationOnce(async function (this: SystemD1WorkflowAdapter, options, input) {
          saving.mockRestore()
          await beforeSave()
          return original(this, options, input)
        })
      restores.push(() => saving.mockRestore())
    }
    return new DecideRecordRetirementAdapter(createContext(db)).execute({
      options: {
        ...context,
        var: { ...createContext(db).var, ...context.var },
        source: {
          planId: input.plan.id,
          ownerContext: "example",
          sourceNamespace: "example-source",
        },
        prepareReplay: async () => ({ guards: [db.prepare("SELECT 1")] }),
        prepareDecision: async () => {
          return { ...command(voter), action: "reject", guards: [db.prepare("SELECT 1")] }
        },
      },

      authentication: {
        accountId: voter,
        tokenVersion: 0,
        issuedAtMs: 0,
        expiresAtMs: at.getTime() + 60000,
        machineCredentialId: null,
        identityBindingId: null,
        sessionFamilyId: null,
      },
      number: started.number,
      action: "reject",
      body: {
        decision_target: {
          proposal_version: 1,
          proposal_digest: started.proposal.digest,
          task_key: "review",
          task_round: 1,
        },
        comment: null,
      },
    })
  }
  const coverage = {
    planId: input.plan.id,
    planDigest: input.plan.digest,
    totalPages: input.plan.totalPages,
    terminalReceiptId: input.terminalReceipt.id,
    terminalReceiptDigest: input.terminalReceipt.digest,
    checkedThrough: input.terminalReceipt.checkedAt,
    assertions: [db.prepare("SELECT 1")],
  }
  const retention = vi
    .spyOn(VerifyRecordRetirementRetentionAdapter.prototype, "verify")
    .mockResolvedValue({ coverage, assertions: [db.prepare("SELECT 1")] })
  const originals = vi
    .spyOn(VerifyRecordRetirementSourceAttachmentsAdapter.prototype, "verify")
    .mockResolvedValue({ coverage, assertions: [db.prepare("SELECT 1")] })
  const keys = vi
    .spyOn(VerifyRecordRetirementStorageKeysAdapter.prototype, "verify")
    .mockResolvedValue({ coverage, assertions: [db.prepare("SELECT 1")] })
  restores.push(
    () => retention.mockRestore(),
    () => originals.mockRestore(),
    () => keys.mockRestore(),
  )
  return { db, query, started, approve, reject, coverage, checks: { retention, originals, keys } }
}

test.each(["retention", "originals", "keys"] as const)(
  "最後の反対票でも安全確認の失敗で承認と票を巻き戻す: %s",
  async (check) => {
    const c = await fixture()
    await c.approve(0)
    await c.approve(1)
    c.checks[check].mockResolvedValue(new Error("safety unavailable"))
    expect(await c.reject()).toBeInstanceOf(Error)
    expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(2)
    const proposal = await c.query.findByNumber(c.started.number)
    if (proposal instanceof Error || proposal === null) {
      throw proposal
    }
    expect(proposal.status).toBe("pending")
  },
)

test.each(["retention", "originals", "keys"] as const)(
  "承認を成立させた反対票の再送でも安全確認を通す: %s",
  async (check) => {
    const c = await fixture()
    await c.approve(0)
    await c.approve(1)
    expect(await c.reject()).toEqual({ status: "approved" })
    c.checks[check].mockResolvedValue(new Error("safety unavailable"))
    expect(await c.reject()).toBeInstanceOf(Error)
    expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(3)
  },
)

test("反対票の準備中に賛成が増えても一括書き込みの安全確認を省かない", async () => {
  const c = await fixture()
  await c.approve(0)
  const failure = [c.db.prepare("SELECT json_extract('{}','safety_changed')")]
  c.checks.retention.mockResolvedValue({ coverage: c.coverage, assertions: failure })
  expect(
    await c.reject(async () => {
      await c.approve(1)
    }),
  ).toBeInstanceOf(Error)
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(2)
  const proposal = await c.query.findByNumber(c.started.number)
  if (proposal instanceof Error || proposal === null) {
    throw proposal
  }
  expect(proposal.status).toBe("pending")
})

test("安全確認を準備できなくても保留の反対票は保存する", async () => {
  const c = await fixture()
  c.checks.retention.mockResolvedValue(new Error("safety unavailable"))
  expect(await c.reject()).toEqual({ status: "pending" })
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(1)
})

test.each(["retention", "originals", "keys"] as const)(
  "安全確認の保存時の失敗も、反対票と承認をまとめて巻き戻す: %s",
  async (check) => {
    const c = await fixture()
    await c.approve(0)
    const guard = new SystemTaskApprovalGuardAdapter(createContext(c.db)).prepare(
      {
        approvalTask: {
          caseId: c.started.workflowCase.id,
          taskKey: "review",
          round: 1,
        },
      },
      sql`WITH target AS (SELECT ${1} AS value) SELECT CASE WHEN value = ${2} THEN 1 ELSE json_extract('{}','safety_changed') END FROM target`,
    )
    c.checks[check].mockResolvedValue({ coverage: c.coverage, assertions: [guard] })
    expect(
      await c.reject(async () => {
        await c.approve(1)
      }),
    ).toBeInstanceOf(Error)
    expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(2)
    const tasks = await c.query.listTasks(c.started.workflowCase.id)
    if (tasks instanceof Error) {
      throw tasks
    }
    expect(tasks[0]?.outcome).toBe("pending")
  },
)

test("承認時だけの検査は未成立の反対票と再送を妨げない", async () => {
  const c = await fixture()
  const guard = new SystemTaskApprovalGuardAdapter(createContext(c.db)).prepare(
    {
      approvalTask: {
        caseId: c.started.workflowCase.id,
        taskKey: "review",
        round: 1,
      },
    },
    sql`SELECT json_extract('{}','safety_changed')`,
  )
  c.checks.retention.mockResolvedValue({ coverage: c.coverage, assertions: [guard] })
  expect(await c.reject()).toEqual({ status: "pending" })
  expect(await c.reject()).toEqual({ status: "pending" })
  expect(await c.query.listAttestations(c.started.workflowCase.id)).toHaveLength(1)
})
