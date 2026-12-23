import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"
import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/permissions"
import { CreateReviewCycle } from "@open-base/core/talent/review/application/create-review-cycle"
import { CreateReviewSheet } from "@open-base/core/talent/review/application/create-review-sheet"
import { ChangeReviewSheet } from "@open-base/core/talent/review/application/change-review-sheet"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewPhaseValue } from "@open-base/core/talent/review/domain/values/review-phase.value"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { ReviewCommandValue } from "@open-base/core/talent/review/domain/values/review-command.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"

type ReviewGoal = {
  id: string
  title: string
  success_criteria: string
  weight: number
  section_key?: string
}

type ReviewAssessment = { goal_id: string; score: number; comment: string }

/** 評価シートへ送る操作。 */
type ReviewSheetCommandInput = { expected_revision: number; reason: string } & (
  | { operation: "revise_goals"; goals: ReviewGoal[] }
  | { operation: "self_evaluate"; assessments: (ReviewAssessment & { actual: string })[] }
  | { operation: "reopen_goals" | "submit_goals" | "submit_evaluation" | "cancel" }
  | {
      operation: "decide"
      action: "approve" | "reject" | "return"
      target: {
        proposal_version: number
        proposal_digest: string
        task_key: string
        task_round: number
      }
      assessments?: ReviewAssessment[]
    }
)

export async function reviewFixture() {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const employees = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employee"],
    ids: fixture.people.map((person) => person.employeeId),
  })
  if (!employees.ok) {
    throw employees.cause
  }
  await fixture.write(
    employees.resources.map((employee) => ({
      organizationId: employee.organizationId,
      type: employee.type,
      id: employee.id,
      state: employee.state,
      effectiveFrom: employee.effectiveFrom,
      effectiveTo: employee.effectiveTo,
      revision: employee.revision + 1,
      attributes: {
        ...employee.attributes,
        employeeCode: `R${fixture.people.findIndex((person) => person.employeeId === employee.id) + 1}`,
      },
    })),
  )
  const db = fixture.database,
    role = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at) VALUES (?, 'custom:review-test', 'custom', 'Review permissions', 0, 0)",
    )
    .bind(role)
    .run()
  await db.batch(
    REVIEW_PERMISSION_KEYS.filter((key) => key !== "review:read:all").map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES (?, ?)")
        .bind(role, key),
    ),
  )
  await db.batch(
    fixture.people.map((person) =>
      db
        .prepare(
          "INSERT INTO system_role_bindings (id, account_id, role_id, created_at) VALUES (?, ?, ?, 0)",
        )
        .bind(crypto.randomUUID(), person.accountId, role),
    ),
  )
  const context = (index: number): Context & ReviewSession => {
    const actor = fixture.people[index]
    if (actor === undefined) {
      throw new Error("actor missing")
    }
    return {
      ...fixture.context,
      actor: {
        ...actor,
        authentication: {
          accountId: actor.accountId,
          tokenVersion: 0,
          issuedAtMs: 0,
          expiresAtMs: Date.now() + 86400000,
          machineCredentialId: null,
          identityBindingId: null,
          sessionFamilyId: null,
        },
      },
      now: () => fixture.at,
    }
  }
  const command = async (
    operation: string,
    input: unknown,
    id: string,
    key = crypto.randomUUID(),
  ) => {
    const canonical = CanonicalSystemJsonValue.create({ operation, input, id })
    if (canonical instanceof Error) {
      throw canonical
    }
    const digest = await ProposalDigestValue.create(canonical)

    return new ReviewCommandValue({
      idempotencyKey: key,
      digest: digest.value,
      reason: "確認した内容",
      operation,
      detail: input,
    })
  }
  const workflow = {
    version: 1 as const,
    steps: [
      {
        key: "review",
        name: "評価者の確認",
        approvers: [
          { type: "employee" as const, employee_code: "R2" },
          { type: "employee" as const, employee_code: "R3" },
        ],
        approval_mode: "all" as const,
        rejection_behavior: "return" as const,
      },
    ],
  }
  const actor = context(0)
  const input = {
    id: crypto.randomUUID(),
    name: "評価期間",
    starts_on: "2026-01-01",
    ends_on: "2026-12-31",
    goal_workflow: workflow,
    evaluation_workflow: workflow,
  }
  const cycleService = new CreateReviewCycle(actor, {
    reviewCycleRepository: new ReviewCycleRepository(actor),
    reviewAccessAdapter: new ReviewAccessAdapter(actor),
    reviewWorkflowAdapter: new ReviewWorkflowAdapter(actor),
  })
  const cycleCommand = await command("create_cycle", input, input.id)
  const cycle = await cycleService.execute({ ...input, command: cycleCommand, session: actor })
  if (cycle instanceof ApplicationError) {
    throw cycle
  }
  const goal = { id: crypto.randomUUID(), title: "目標", success_criteria: "完了条件", weight: 100 }
  const sheetInput = { id: crypto.randomUUID(), cycle_id: cycle.id, goals: [goal] }
  const sheet = await new CreateReviewSheet(actor, {
    reviewSheetRepository: new ReviewSheetRepository(actor),
    cyclesRepository: new ReviewCycleRepository(actor),
    reviewAccessAdapter: new ReviewAccessAdapter(actor),
  }).execute({
    ...sheetInput,
    command: await command("create_sheet", sheetInput, sheetInput.id),
    session: actor,
  })
  if (sheet instanceof ApplicationError) {
    throw sheet
  }
  const change = async (
    index: number,
    input: ReviewSheetCommandInput,
    key = crypto.randomUUID(),
  ) => {
    const actor = context(index)
    const changed = await new ChangeReviewSheet(actor, {
      reviewSheetRepository: new ReviewSheetRepository(actor),
      reviewAccessAdapter: new ReviewAccessAdapter(actor),
      reviewWorkflowAdapter: new ReviewWorkflowAdapter(actor),
    }).execute({
      id: sheet.id,
      ...input,
      command: await command(input.operation, input, sheet.id, key),
      session: actor,
    })
    if (changed instanceof ApplicationError) {
      throw changed
    }
    return changed
  }
  const target = async () => {
    const current = await new ReviewSheetRepository(actor).find(sheet.id)
    if (current instanceof ApplicationError) {
      throw current
    }
    if (!current?.approval) {
      throw new Error("approval missing")
    }
    const proposal = await new SystemProposals(actor)
      .withVisibility({
        visibleCompletionOperationKeys: ReviewPhaseValue.all().map(
          (phase) => phase.completionOperationKey,
        ),
      })
      .findByNumber(current.approval.number)
    if (proposal === null || proposal instanceof Error) {
      throw new Error("proposal missing")
    }
    return {
      proposal_version: proposal.version,
      proposal_digest: proposal.digest,
      task_key: proposal.currentTaskKey!,
      task_round: proposal.currentTaskRound!,
    }
  }
  return {
    ...fixture,
    context,
    command,
    workflow,
    cycle,
    cycleService,
    cycleInput: input,
    cycleCommand,
    sheet,
    goal,
    change,
    target,
  }
}
