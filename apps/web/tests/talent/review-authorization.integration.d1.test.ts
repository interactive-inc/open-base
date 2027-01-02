import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, vi, test } from "vitest"
import { rejects } from "node:assert/strict"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { startLeave } from "@tests/company/start-leave.test-support"
import { reviewHttpFixture } from "@tests/talent/review-http.test-support"
import { REVIEW_PERMISSION_KEYS } from "@open-base/core/talent/review/permissions"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { CreateReviewCycle } from "@open-base/core/talent/review/application/create-review-cycle"
import { ChangeReviewSheet } from "@open-base/core/talent/review/application/change-review-sheet"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { CreateDelegation } from "@open-base/core/system/workflow/application/create-delegation"
import { RevokeDelegation } from "@open-base/core/system/workflow/application/revoke-delegation"
import { DelegationRepository } from "@open-base/core/system/workflow/infrastructure/repositories/delegation.repository"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { ReviewReadAuthorityAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-read-authority.adapter"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"

type Fixture = Awaited<ReturnType<typeof reviewHttpFixture>>

/** 他の人へ権限が波及しないよう、対象Accountだけに専用roleを付ける。 */
async function permissions(fixture: Fixture, index: number, keys: ReadonlyArray<string>) {
  const accountId = fixture.people[index]!.accountId
  const roleId = crypto.randomUUID()
  await fixture.database
    .prepare(
      "DELETE FROM system_role_bindings WHERE account_id = ? AND role_id IN (SELECT id FROM system_iam_roles WHERE key LIKE 'custom:review-%')",
    )
    .bind(accountId)
    .run()
  await fixture.database
    .prepare(
      "INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at) VALUES (?, ?, 'custom', 'Review permissions', 0, 0)",
    )
    .bind(roleId, `custom:review-${roleId}`)
    .run()
  if (keys.length > 0) {
    await fixture.database.batch(
      keys.map((key) =>
        fixture.database
          .prepare(
            "INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES (?, ?)",
          )
          .bind(roleId, key),
      ),
    )
  }
  await fixture.database
    .prepare(
      "INSERT INTO system_role_bindings (id, account_id, role_id, created_at) VALUES (?, ?, ?, 0)",
    )
    .bind(crypto.randomUUID(), accountId, roleId)
    .run()
}

test("評価権限を失った過去の判断者へ、申請の番号としても評価を開示しない", async () => {
  const fixture = await reviewHttpFixture()
  const submitted = await fixture.change(0, {
    operation: "submit_goals",
    expected_revision: 1,
    reason: "提出",
  })
  await fixture.change(1, {
    operation: "decide",
    action: "approve",
    target: await fixture.target(),
    expected_revision: 2,
    reason: "確認",
  })
  await permissions(fixture, 1, ["application:read:all"])
  expect((await fixture.call(1, `/talent/reviews/sheets/${fixture.sheet.id}`)).status).toBe(403)
  expect(
    (await fixture.call(1, `/company/application-requests/${submitted.approval!.number}`)).status,
  ).toBe(404)
})

test("全ての申請を読む権限でも、無関係な評価と無効化した業務の内容は開示しない", async () => {
  const fixture = await reviewHttpFixture()
  const submitted = await fixture.change(0, {
    operation: "submit_goals",
    expected_revision: 1,
    reason: "提出",
  })
  await permissions(fixture, 3, ["application:read:all"])
  expect((await fixture.call(3, `/talent/reviews/sheets/${fixture.sheet.id}`)).status).toBe(403)
  const path = `/company/application-requests/${submitted.approval!.number}?version=1`
  expect((await fixture.call(3, path)).status).toBe(404)
  expect((await fixture.call(3, path, undefined, { DISABLED_DEFAULT_APPS: "review" })).status).toBe(
    404,
  )
})

/** 全社閲覧を与えず、実際の委任と固定した承認規程で提出する。 */
async function delegatedFixture() {
  const fixture = await reviewHttpFixture()
  await permissions(fixture, 3, ["review:read", "review:decide"])
  const cycle = await fixture.createCycle({
    id: crypto.randomUUID(),
    goal_workflow: {
      ...fixture.workflow,
      steps: fixture.workflow.steps.map((step) => ({ ...step, allow_delegation: true })),
    },
  })
  const sheet = await fixture.createSheet(0, {
    id: crypto.randomUUID(),
    cycle_id: cycle.id,
    goals: [fixture.goal],
  })
  await fixture.change(
    0,
    { operation: "submit_goals", expected_revision: 1, reason: "提出" },
    crypto.randomUUID(),
    sheet.id,
  )
  const deps = { delegationRepository: new DelegationRepository(fixture.context) }
  const delegation = await new CreateDelegation(fixture.context, deps).execute({
    delegatorAccountId: fixture.people[1]!.accountId,
    delegateAccountId: fixture.people[3]!.accountId,
    procedureKey: null,
    startsAt: fixture.at,
    endsAt: new Date(fixture.at.getTime() + 600000),
    createdAt: fixture.at,
  })
  if (delegation instanceof Error) {
    throw delegation
  }
  const revokeDelegation = () =>
    new RevokeDelegation(fixture.context, deps).execute({
      number: delegation.number ?? 0,
      delegatorAccountId: delegation.delegatorAccountId,
      revokedAt: fixture.at,
    })
  return { ...fixture, delegatedSheet: sheet, delegation, revokeDelegation }
}

test("全社閲覧のない正当な委任先も一覧・詳細・履歴を読み、取消後はすべて拒否する", async () => {
  const fixture = await delegatedFixture()
  const path = `/talent/reviews/sheets/${fixture.delegatedSheet.id}`
  expect((await fixture.call(3, path)).status).toBe(200)
  expect((await fixture.call(3, `${path}/history`)).status).toBe(200)
  const inbox = await fixture.call(3, "/talent/reviews/sheets?scope=inbox")
  expect(await inbox.json()).toMatchObject({ data: [{ id: fixture.delegatedSheet.id }] })
  await fixture.revokeDelegation()
  expect((await fixture.call(3, path)).status).toBe(403)
  expect((await fixture.call(3, `${path}/history`)).status).toBe(403)
  expect(await (await fixture.call(3, "/talent/reviews/sheets?scope=inbox")).json()).toMatchObject({
    data: [],
  })
})

test("休職した評価者が判断を任せた人も、一覧と詳細を読んで判断できる", async () => {
  const fixture = await delegatedFixture()
  await startLeave(fixture, fixture.people[1]!.employeeId)
  const id = fixture.delegatedSheet.id

  expect((await fixture.call(3, `/talent/reviews/sheets/${id}`)).status).toBe(200)
  const inbox = await fixture.call(3, "/talent/reviews/sheets?scope=inbox")
  expect(await inbox.json()).toMatchObject({ data: [{ id }] })
  const decided = await fixture.change(
    3,
    {
      operation: "decide",
      action: "approve",
      target: await fixture.target(id),
      expected_revision: 2,
      reason: "確認",
    },
    crypto.randomUUID(),
    id,
  )
  expect(decided).toMatchObject({ status: "goals_pending", revision: 3 })
})

test("退職した本人のシートは、評価者が読めて、承認は断り、却下で片付く", async () => {
  const fixture = await reviewHttpFixture()
  await fixture.change(0, { operation: "submit_goals", expected_revision: 1, reason: "提出" })
  await endEmployment(fixture.database, fixture.people[0]!.employeeId)
  const path = `/talent/reviews/sheets/${fixture.sheet.id}`
  const decide = async (action: "approve" | "reject" | "return") =>
    fixture.change(1, {
      operation: "decide",
      action,
      target: await fixture.target(),
      expected_revision: 2,
      reason: "確認",
    })

  expect((await fixture.call(1, path)).status).toBe(200)
  expect(await (await fixture.call(1, "/talent/reviews/sheets?scope=inbox")).json()).toMatchObject({
    data: [{ id: fixture.sheet.id }],
  })
  // 判断する人でなければ、本人が居なくなっても読めない。
  await permissions(fixture, 3, ["review:read"])
  expect((await fixture.call(3, path)).status).toBe(403)

  await expect(decide("approve")).rejects.toMatchObject({ code: "applicant_inactive" })
  // 直して出し直す人が居ないので、差し戻せない。
  await expect(decide("return")).rejects.toMatchObject({
    code: "decision_action_does_not_match_workflow",
  })
  expect(await decide("reject")).toMatchObject({ status: "goals_rejected" })
})

test("前の段階で判断した人を外す段階でも、判断できる評価者はシートを読める", async () => {
  const fixture = await reviewHttpFixture()
  const responsibility = fixture.resources.find((each) => each.type === "responsibility")!
  const assignment = fixture.resources.find((each) => each.type === "responsibility-assignment")!
  // 前の段階で判断する人は、代理を認めずに同じ責任を持つ。外すかどうかで、代理を認めるかが変わる。
  await fixture.write([
    {
      ...responsibility,
      id: "responsibility:final",
      attributes: { code: "FINAL", officialName: "Final approval" },
    },
    ...[1, 2].map((index) => ({
      ...assignment,
      id: `assignment:final-${index}`,
      attributes: {
        ...assignment.attributes,
        responsibilityId: "responsibility:final",
        holderType: "employee",
        holderId: fixture.people[index]!.employeeId,
        authorityScopeId: null,
        delegationAllowed: index === 2,
      },
    })),
  ])
  const cycle = {
    ...fixture.cycleInput,
    id: crypto.randomUUID(),
    reason: "二段階の承認",
    goal_workflow: {
      version: 1,
      steps: [
        { key: "first", name: "一次", approvers: [{ type: "employee", employee_code: "R2" }] },
        {
          key: "final",
          name: "最終",
          approvers: [],
          exclude_prior_deciders: true,
          governance_authority: {
            organization_id: CompanyOrganizationIdValue.DEFAULT,
            responsibility_code: "FINAL",
            scope: null,
          },
        },
      ],
    },
  }
  const created = await fixture.call(0, "/talent/reviews/cycles", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(cycle),
  })
  expect(created.status).toBe(201)
  const { id } = await fixture.createSheet(0, {
    id: crypto.randomUUID(),
    cycle_id: cycle.id,
    goals: [fixture.goal],
  })
  const change = (index: number, input: Parameters<Fixture["change"]>[1]) =>
    fixture.change(index, input, crypto.randomUUID(), id)
  await change(0, { operation: "submit_goals", expected_revision: 1, reason: "提出" })
  await change(1, {
    operation: "decide",
    action: "approve",
    target: await fixture.target(id),
    expected_revision: 2,
    reason: "確認",
  })

  expect((await fixture.call(2, `/talent/reviews/sheets/${id}`)).status).toBe(200)
  expect((await fixture.call(1, `/talent/reviews/sheets/${id}`)).status).toBe(403)
})

test("期間管理者は評価本文を見ず、未作成者を含む目標提出率を読める", async () => {
  const fixture = await reviewHttpFixture()
  const cycle = await fixture.createCycle({ id: crypto.randomUUID(), ends_on: "2099-12-31" })
  const sheet = await fixture.createSheet(0, {
    id: crypto.randomUUID(),
    cycle_id: cycle.id,
    goals: [fixture.goal],
  })
  const path = `/talent/reviews/cycles/${cycle.id}?progress=true`
  await permissions(fixture, 3, ["review:read"])
  expect((await fixture.call(3, path)).status).toBe(403)
  await permissions(fixture, 3, ["review:manage"])
  expect((await fixture.call(3, `/talent/reviews/sheets/${sheet.id}`)).status).toBe(403)
  const before = await fixture.call(3, path)
  expect(before.status, await before.clone().text()).toBe(200)
  const stats = (await before.json()) as { target_count: number }
  expect(stats.target_count).toBeGreaterThan(1)
  expect(stats).toMatchObject({
    created_count: 1,
    not_created_count: stats.target_count - 1,
    goals: { submitted: 0, percent: 0 },
  })
  await fixture.change(
    0,
    { operation: "submit_goals", expected_revision: 1, reason: "提出" },
    crypto.randomUUID(),
    sheet.id,
  )
  const after = await (await fixture.call(3, path)).json()
  expect(after).toMatchObject({
    goals: { submitted: 1, percent: Math.round(10000 / stats.target_count) / 100 },
    evaluation: { submitted: 0 },
  })
  expect(JSON.stringify(after)).not.toContain(sheet.id)
  for (const person of fixture.people) {
    expect(JSON.stringify(after)).not.toContain(person.employeeId)
  }
})

test("対象を固定した期間は承認後に名簿を差し替えられず、対象外の評価票は受け付けない", async () => {
  const f = await reviewHttpFixture()
  const id = crypto.randomUUID()
  const save = (ids: string[]) =>
    f.call(0, "/talent/reviews/cycles", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ ...f.cycleInput, id, target_employee_ids: ids, reason: "対象を設定" }),
    })
  const created = await save([f.people[0]!.employeeId])
  expect(created.status, await created.text()).toBe(201)
  const sheet = await f.createSheet(0, { id: crypto.randomUUID(), cycle_id: id, goals: [f.goal] })
  await f.change(
    0,
    { operation: "submit_goals", expected_revision: 1, reason: "提出" },
    crypto.randomUUID(),
    sheet.id,
  )
  for (const actor of [1, 2]) {
    await f.change(
      actor,
      {
        operation: "decide",
        action: "approve",
        target: await f.target(sheet.id),
        expected_revision: actor + 1,
        reason: "確認",
      },
      crypto.randomUUID(),
      sheet.id,
    )
  }
  expect((await save([f.people[1]!.employeeId])).status).toBe(409)
  await expect(
    f.createSheet(1, { id: crypto.randomUUID(), cycle_id: id, goals: [f.goal] }),
  ).rejects.toMatchObject({ code: "outside_review_roster" })
  const path = `/talent/reviews/cycles/${id}?progress=true`
  expect((await f.call(0, path + "&target_employee_ids=OTHER")).status).toBe(400)
  expect(await (await f.call(0, path)).json()).toMatchObject({
    target_count: 1,
    created_count: 1,
    roster_basis: "fixed",
    roster_on: null,
    goals: { submitted: 1, percent: 100 },
  })
})

test("本人・評価者・無関係な利用者・全社閲覧者・管理者の閲覧範囲を分ける", async () => {
  const fixture = await reviewHttpFixture()
  const localKeys = REVIEW_PERMISSION_KEYS.filter((key) => key !== "review:read:all")
  for (const index of [0, 1, 2, 3]) {
    await permissions(fixture, index, localKeys)
  }
  const path = `/talent/reviews/sheets/${fixture.sheet.id}`
  expect((await fixture.call(0, path)).status).toBe(200)
  expect((await fixture.call(1, path)).status).toBe(403)
  await fixture.change(0, { operation: "submit_goals", expected_revision: 1, reason: "提出" })
  expect((await fixture.call(1, path)).status).toBe(200)
  expect((await fixture.call(3, path)).status).toBe(403)
  expect((await fixture.call(3, `${path}/history`)).status).toBe(403)
  expect((await fixture.call(3, "/talent/reviews/sheets?scope=all")).status).toBe(403)
  await permissions(fixture, 3, ["review:read", "review:read:all"])
  expect((await fixture.call(3, path)).status).toBe(200)
  await permissions(fixture, 3, ["system:admin"])
  expect((await fixture.call(3, path)).status).toBe(200)
  expect((await fixture.call(1, "/talent/reviews/sheets?scope=all")).status).toBe(403)
})

/** 従業員番号を公開Company経由で訂正し、資格の変化を実データとして作る。 */
async function employeeCode(fixture: Fixture, index: number, code: string) {
  const employees = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employee"],
    ids: [fixture.people[index]!.employeeId],
  })
  if (!employees.ok || employees.resources[0] === undefined) {
    throw new Error("employee missing")
  }
  const employee = employees.resources[0]
  await fixture.write([
    {
      organizationId: employee.organizationId,
      type: employee.type,
      id: employee.id,
      state: employee.state,
      effectiveFrom: employee.effectiveFrom,
      effectiveTo: employee.effectiveTo,
      revision: employee.revision + 1,
      attributes: { ...employee.attributes, employeeCode: code },
    },
  ])
}

test("従業員番号の再割当てで旧評価者も新しい番号の保持者も既存案件を読めない", async () => {
  const fixture = await reviewHttpFixture()
  await fixture.change(0, { operation: "submit_goals", expected_revision: 1, reason: "提出" })
  const path = `/talent/reviews/sheets/${fixture.sheet.id}`
  expect((await fixture.call(1, path)).status).toBe(200)
  await employeeCode(fixture, 1, "OLD-REVIEWER")
  await employeeCode(fixture, 3, "R2")
  for (const index of [1, 3]) {
    expect((await fixture.call(index, path)).status).toBe(403)
    expect((await fixture.call(index, `${path}/history`)).status).toBe(403)
  }
})

test.each(["detail", "history", "inbox"] as const)(
  "%sの取得中に委任が取り消されたら内容を開示しない",
  async (view) => {
    const fixture = await delegatedFixture()
    const prototype = SystemProposals.prototype
    const query = new SystemProposals(fixture.context)
    const original = query.findDelegation.bind(query)
    const spy = vi.spyOn(prototype, "findDelegation").mockImplementation(async (input) => {
      const delegation = await original(input)
      if (delegation !== null && !(delegation instanceof Error)) {
        await fixture.revokeDelegation()
      }
      return delegation
    })
    try {
      const base = `/talent/reviews/sheets/${fixture.delegatedSheet.id}`
      const paths = {
        detail: base,
        history: `${base}/history`,
        inbox: "/talent/reviews/sheets?scope=inbox",
      }
      const response = await fixture.call(3, paths[view])
      expect(response.status).toBe(409)
      expect(await response.text()).not.toContain(fixture.goal.success_criteria)
    } finally {
      spy.mockRestore()
    }
  },
)

test("会社資格の検査後に資格が失われたら履歴の開示を拒否する", async () => {
  const fixture = await reviewHttpFixture()
  await fixture.change(0, { operation: "submit_goals", expected_revision: 1, reason: "提出" })
  const prototype = ReviewReadAuthorityAdapter.prototype
  const authority = new ReviewReadAuthorityAdapter(fixture.context)
  const original = authority.prepare.bind(authority)
  const spy = vi.spyOn(prototype, "prepare").mockImplementation(async (session, sheet) => {
    const guards = await original(session, sheet)
    await employeeCode(fixture, 1, "FORMER-REVIEWER")
    return guards
  })
  try {
    const response = await fixture.call(1, `/talent/reviews/sheets/${fixture.sheet.id}/history`)
    expect(response.status).toBe(409)
    expect(await response.text()).not.toContain(fixture.goal.success_criteria)
  } finally {
    spy.mockRestore()
  }
})

test("全社閲覧の取消が履歴の取得中でも開示を止める", async () => {
  const fixture = await reviewHttpFixture()
  await permissions(fixture, 3, ["review:read", "review:read:all"])
  const prototype = ReviewSheetRepository.prototype
  const repository = new ReviewSheetRepository(createContext(fixture.env.DB))
  const original = repository.history.bind(repository)
  const spy = vi.spyOn(prototype, "history").mockImplementation(async (id, limit, offset) => {
    const history = await original(id, limit, offset)
    await fixture.database
      .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key = 'review:read:all'")
      .run()
    return history
  })
  try {
    const response = await fixture.call(3, `/talent/reviews/sheets/${fixture.sheet.id}/history`)
    expect(response.status).toBe(409)
    expect(await response.text()).not.toContain(fixture.goal.success_criteria)
  } finally {
    spy.mockRestore()
  }
})

test("委任の期限切れ・在籍資格の喪失・閲覧権限の取消後は詳細と履歴を拒否する", async () => {
  const fixture = await delegatedFixture()
  const path = `/talent/reviews/sheets/${fixture.delegatedSheet.id}`
  const later = new Date(fixture.delegation.endsAt.getTime() + 1).toISOString()
  expect((await fixture.call(3, path, undefined, { NOW: later })).status).toBe(403)
  expect((await fixture.call(3, `${path}/history`, undefined, { NOW: later })).status).toBe(403)
  await employeeCode(fixture, 1, "FORMER-DELEGATOR")
  expect((await fixture.call(3, path)).status).toBe(403)
  await permissions(fixture, 3, ["review:decide"])
  expect((await fixture.call(3, `${path}/history`)).status).toBe(403)
})

test("評価者の判断権限だけでは他人の目標を変更できず、機械主体に評価を開示しない", async () => {
  const fixture = await reviewHttpFixture()
  expect(await fixture.access(1, "review:read", crypto.randomUUID())).toMatchObject({
    constructor: ForbiddenError,
    code: "human_session_required",
  })
  const response = await fixture.call(1, `/talent/reviews/sheets/${fixture.sheet.id}/commands`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify({
      operation: "revise_goals",
      expected_revision: 1,
      reason: "他人の変更",
      goals: [fixture.goal],
    }),
  })
  expect(response.status).toBe(403)
  const own = await fixture.call(0, `/talent/reviews/sheets/${fixture.sheet.id}`)
  expect(own.headers.get("cache-control")).toBe("no-store")
})

test("人のPrincipalを確認できない主体は、閲覧権限と従業員対応があっても拒否する", async () => {
  const fixture = await reviewHttpFixture()
  await fixture.database
    .prepare("DELETE FROM system_principals WHERE account_id = ?")
    .bind(fixture.people[0]!.accountId)
    .run()
  expect(await fixture.access(0, "review:read")).toMatchObject({
    constructor: ForbiddenError,
    code: "human_session_required",
  })
})

test("期間作成が確定して応答だけ失敗しても、資格喪失後に成功済み内容を再送しない", async () => {
  const fixture = await reviewHttpFixture()
  const id = crypto.randomUUID()
  const input = { ...fixture.cycleInput, id }
  const cycle = ReviewCycleEntity.create({
    id,
    name: fixture.cycle.name,
    startsOn: fixture.cycle.startsOn,
    endsOn: fixture.cycle.endsOn,
    evaluationPolicy: fixture.cycle.evaluationPolicy,
    createdByAccountId: fixture.cycle.createdByAccountId,
    createdAt: fixture.cycle.createdAt,
    goalsProcedureKey: `review_${id.replaceAll("-", "")}_goals`,
    evaluationProcedureKey: `review_${id.replaceAll("-", "")}_evaluation`,
  })
  if (cycle instanceof ApplicationError) {
    throw cycle
  }
  const { session, context } = await fixture.authorized(0, "review:manage")
  const statements = new ReviewWorkflowAdapter(context).prepareCycle(session, cycle, {
    goals: input.goal_workflow,
    evaluation: input.evaluation_workflow,
  })
  if (statements instanceof ApplicationError) {
    throw statements
  }
  const command = await fixture.command("create_cycle", input, id)
  const repository = new ReviewCycleRepository(context)
  const batch = fixture.database.batch.bind(fixture.database)
  const spy = vi.spyOn(fixture.database, "batch").mockImplementationOnce(async (statements_) => {
    await batch(statements_)
    await fixture.database
      .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key = 'review:manage'")
      .run()
    throw new Error("response_unavailable")
  })
  try {
    await rejects(
      repository.save(session.actor.accountId, cycle, command, statements),
      /system_read_authorization_changed/,
    )
    expect(await repository.find(id)).toMatchObject({ id })
  } finally {
    spy.mockRestore()
  }
})

test("同じ冪等キーの再送は今もシートを読める人にだけ前の結果を返し、読めなくなった人にはシートが無いと答える", async () => {
  const fixture = await reviewHttpFixture()
  const submit = { operation: "submit_goals" as const, expected_revision: 1, reason: "提出" }
  const submitKey = crypto.randomUUID()
  const submitted = await fixture.change(0, submit, submitKey)
  expect(await fixture.change(0, submit, submitKey)).toEqual(submitted)
  const decision = {
    operation: "decide" as const,
    action: "approve" as const,
    target: await fixture.target(),
    expected_revision: 2,
    reason: "確認",
  }
  const decisionKey = crypto.randomUUID()
  const decided = await fixture.change(1, decision, decisionKey)
  expect(await fixture.change(1, decision, decisionKey)).toEqual(decided)
  // 判断の権限は残っても、シートを読めなくなった判断者には前の結果を返さない。
  await permissions(fixture, 1, ["review:decide"])
  await expect(fixture.change(1, decision, decisionKey)).rejects.toMatchObject({
    constructor: NotFoundError,
    code: "sheet_not_found",
  })
  // 本人も、変更の権限だけが残って読めなくなれば同じく答える。
  await permissions(fixture, 0, ["review:write"])
  await expect(fixture.change(0, submit, submitKey)).rejects.toMatchObject({
    constructor: NotFoundError,
    code: "sheet_not_found",
  })
  await permissions(fixture, 0, ["review:read", "review:write"])
  expect(await fixture.change(0, submit, submitKey)).toEqual(submitted)
})

test("シートを作った要求の再送も、今もシートを読めるときだけ前の結果を返す", async () => {
  const fixture = await reviewHttpFixture()
  // 期間ごとに一人一枚なので、まだシートの無い人で作る。
  const input = { id: crypto.randomUUID(), cycle_id: fixture.cycle.id, goals: [fixture.goal] }
  const command = await fixture.command("create_sheet", input, input.id)
  const created = await fixture.createSheet(3, input, command)
  expect(await fixture.createSheet(3, input, command)).toEqual(created)
  await permissions(fixture, 3, ["review:write"])
  await expect(fixture.createSheet(3, input, command)).rejects.toMatchObject({
    constructor: NotFoundError,
    code: "sheet_not_found",
  })
})

/** 入口が確かめた後、保存する前に、評価の本人の資格を失わせる。 */
const losses: ReadonlyArray<[string, (fixture: Fixture) => Promise<unknown>]> = [
  [
    "権限",
    (fixture) =>
      fixture.database
        .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key LIKE 'review:%'")
        .run(),
  ],
  [
    "アカウント",
    (fixture) =>
      fixture.database
        .prepare(
          "UPDATE system_accounts SET status = 'suspended', token_version = token_version + 1, updated_at = updated_at + 1 WHERE id = ?",
        )
        .bind(fixture.people[0]!.accountId)
        .run(),
  ],
  ["会社での資格", (fixture) => employeeCode(fixture, 0, "FORMER-OWNER")],
]

test.each(losses)("確かめた後に%sを失った人の変更は、何も残さずに断る", async (_, lose) => {
  const fixture = await reviewHttpFixture()
  const manage = await fixture.authorized(0, "review:manage")
  const write = await fixture.authorized(0, "review:write")
  const cycle = { ...fixture.cycleInput, id: crypto.randomUUID() }
  const submit = { operation: "submit_goals" as const, expected_revision: 1, reason: "提出" }
  const revise = {
    operation: "revise_goals" as const,
    expected_revision: 1,
    goals: [fixture.goal],
    reason: "修正",
  }
  const change = new ChangeReviewSheet(write.context, {
    reviewSheetRepository: new ReviewSheetRepository(write.context),
    reviewAccessAdapter: new ReviewAccessAdapter(write.context),
    reviewWorkflowAdapter: new ReviewWorkflowAdapter(write.context),
  })
  await lose(fixture)
  const results = [
    await new CreateReviewCycle(manage.context, {
      reviewCycleRepository: new ReviewCycleRepository(manage.context),
      reviewWorkflowAdapter: new ReviewWorkflowAdapter(manage.context),
    }).execute({
      ...cycle,
      session: manage.session,
      command: await fixture.command("create_cycle", cycle, cycle.id),
    }),
    await change.execute({
      ...revise,
      id: fixture.sheet.id,
      session: write.session,
      command: await fixture.command(revise.operation, revise, fixture.sheet.id),
    }),
    await change.execute({
      ...submit,
      id: fixture.sheet.id,
      session: write.session,
      command: await fixture.command(submit.operation, submit, fixture.sheet.id),
    }),
  ]
  for (const result of results) {
    expect(result).toBeInstanceOf(ConflictError)
  }
  expect(results).toMatchObject([
    { code: "cycle_write_conflict" },
    { code: "review_write_conflict" },
    { code: "review_submission_conflict" },
  ])
  expect(await new ReviewSheetRepository(write.context).history(fixture.sheet.id)).toHaveLength(1)
  expect(await new ReviewCycleRepository(write.context).list()).toHaveLength(1)
  expect(
    await fixture.database.prepare("SELECT count(*) AS n FROM system_proposals").first<number>("n"),
  ).toBe(0)
})
