import { databaseMiddleware } from "@/api/database-middleware"
import { factory } from "@/api/http/factory"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { ApplicationError } from "@open-base/core/lib/errors"
import { EmployedActorAuthorization } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { AuthorizeSystemRead } from "@open-base/core/access/authorization/interface/queries/authorize-system-read"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { REVIEW_PERMISSION_KEYS } from "@open-base/core/review/review/permissions"
import { CreateReviewCycle } from "@open-base/core/review/review/application/create-review-cycle"
import { CreateReviewSheet } from "@open-base/core/review/review/application/create-review-sheet"
import { ChangeReviewSheet } from "@open-base/core/review/review/application/change-review-sheet"
import { ReviewCycleRepository } from "@open-base/core/review/review/infrastructure/repositories/review-cycle.repository"
import { ReviewSheetRepository } from "@open-base/core/review/review/infrastructure/repositories/review-sheet.repository"
import { ReviewPhaseValue } from "@open-base/core/review/review/domain/values/review-phase.value"
import { ReviewAccessAdapter } from "@open-base/core/review/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/review/review/infrastructure/adapters/review-workflow.adapter"
import { ReviewCommandValue } from "@open-base/core/review/review/domain/values/review-command.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"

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
  /** 評価の入口と同じ道で人を確かめ、実行環境と操作する人か、断った理由を返す。 */
  const access = async (
    index: number,
    permission: Parameters<typeof requireReviewAccess>[1],
    machineCredentialId: string | null = null,
  ) => {
    const person = fixture.people[index]
    if (person === undefined) {
      throw new Error("actor missing")
    }
    const granted: Awaited<ReturnType<typeof requireReviewAccess>>[] = []
    const refused: Error[] = []
    const app = factory
      .createApp()
      .use(databaseMiddleware, async (c, next) => {
        const authentication = {
          accountId: person.accountId,
          tokenVersion: 0,
          issuedAtMs: 0,
          expiresAtMs: Date.now() + 86400000,
          machineCredentialId,
          identityBindingId: null,
          sessionFamilyId: null,
        }
        c.set("now", () => fixture.at)
        c.set("auditContext", fixture.context.var.auditContext)
        const proof = await new AuthorizeSystemRead(c).execute({ authentication, at: fixture.at })
        const session = new CompanySessionValue({
          ...person,
          employmentStatus: "ACTIVE",
          permissions: proof === null || proof instanceof Error ? new Set() : proof.permissionKeys,
          roleKeys: [],
        })
        c.set("session", session)
        c.set("bearerReadAuthentication", authentication)
        c.set("requireEmployedActor", (required, ...requiredPermissions) =>
          new EmployedActorAuthorization(c).execute({
            permission: required,
            requiredPermissions,
            session,
            authentication,
            requestId: c.var.auditContext.requestId,
          }),
        )
        await next()
      })
      .onError((error, c) => {
        refused.push(error)
        return c.body(null)
      })
      .get("/", async (c) => {
        granted.push(await requireReviewAccess(c, permission))
        return c.body(null)
      })
    await app.request("/", undefined, fixture.context.env)
    return granted[0] ?? refused[0] ?? new Error("review access was not requested")
  }
  /** 確かめに通る人の実行環境。断られたら、その理由を投げる。 */
  const authorized = async (...props: Parameters<typeof access>) => {
    const result = await access(...props)
    if (result instanceof Error) {
      throw result
    }
    return result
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
  const input = {
    id: crypto.randomUUID(),
    name: "評価期間",
    starts_on: "2026-01-01",
    ends_on: "2026-12-31",
    goal_workflow: workflow,
    evaluation_workflow: workflow,
  }
  /** 期間を作る。省いた項目は、最初の期間と同じにする。 */
  const createCycle = async (changes: Partial<typeof input> = {}) => {
    const { session, context } = await authorized(0, "review:manage")
    const cycleInput = { ...input, ...changes }
    const cycle = await new CreateReviewCycle(context, {
      reviewCycleRepository: new ReviewCycleRepository(context),
      reviewWorkflowAdapter: new ReviewWorkflowAdapter(context),
    }).execute({
      ...cycleInput,
      command: await command("create_cycle", cycleInput, cycleInput.id),
      session,
    })
    if (cycle instanceof ApplicationError) {
      throw cycle
    }
    return cycle
  }
  const goal = { id: crypto.randomUUID(), title: "目標", success_criteria: "完了条件", weight: 100 }
  /** シートを作る。渡した要求をもう一度渡すと、同じ冪等キーの再送になる。 */
  const createSheet = async (
    index: number,
    sheetInput: { id: string; cycle_id: string; goals: ReviewGoal[] },
    sheetCommand?: ReviewCommandValue,
  ) => {
    const { session, context } = await authorized(index, "review:write")
    const sheet = await new CreateReviewSheet(context, {
      reviewSheetRepository: new ReviewSheetRepository(context),
      cyclesRepository: new ReviewCycleRepository(context),
      reviewAccessAdapter: new ReviewAccessAdapter(context),
    }).execute({
      ...sheetInput,
      command: sheetCommand ?? (await command("create_sheet", sheetInput, sheetInput.id)),
      session,
    })
    if (sheet instanceof ApplicationError) {
      throw sheet
    }
    return sheet
  }
  const cycle = await createCycle()
  const sheet = await createSheet(0, {
    id: crypto.randomUUID(),
    cycle_id: cycle.id,
    goals: [goal],
  })
  const change = async (
    index: number,
    input: ReviewSheetCommandInput,
    key = crypto.randomUUID(),
    id = sheet.id,
  ) => {
    const { session, context } = await authorized(
      index,
      input.operation === "decide" ? "review:decide" : "review:write",
    )
    const changed = await new ChangeReviewSheet(context, {
      reviewSheetRepository: new ReviewSheetRepository(context),
      reviewAccessAdapter: new ReviewAccessAdapter(context),
      reviewWorkflowAdapter: new ReviewWorkflowAdapter(context),
    }).execute({
      id,
      ...input,
      command: await command(input.operation, input, id, key),
      session,
    })
    if (changed instanceof ApplicationError) {
      throw changed
    }
    return changed
  }
  const target = async (id = sheet.id) => {
    const current = await new ReviewSheetRepository(fixture.context).find(id)
    if (current instanceof ApplicationError) {
      throw current
    }
    if (!current?.approval) {
      throw new Error("approval missing")
    }
    const proposal = await new SystemProposals(fixture.context)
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
    access,
    authorized,
    command,
    workflow,
    cycle,
    createCycle,
    createSheet,
    cycleInput: input,
    sheet,
    goal,
    change,
    target,
  }
}
