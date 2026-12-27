import { expect, test } from "vitest"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createProcedureCandidatesTestContext } from "@tests/company/procedure-candidates.test-support"
import { employedApiFixture } from "@tests/employed-api"

const templates = "company/application-templates"
const applications = "company/application-requests"

/** 従業員番号で名指しした人の一人が決め、反対なら差し戻す段階。人は番号で表し、0 は申請者。 */
const stepOf = (
  key: string,
  approvers: ReadonlyArray<number>,
  settings: Readonly<Record<string, unknown>> = {},
) => ({
  key,
  name: key,
  approvers: approvers.map((index) => ({
    type: "employee",
    employee_code: `REVIEWER_${index}`,
  })),
  rejection_behavior: "return",
  ...settings,
})

const exclusive = { exclude_prior_deciders: true }

const committee = {
  organization_id: CompanyOrganizationIdValue.DEFAULT,
  responsibility_code: "APPROVE",
  scope: { scope_type: "amount", currency_code: "JPY", amount_field: "amount" },
}

/** 二つの段階の様式を公開し、申請を一件出す。3 は様式と判断者の付け替えの権限も持つ。 */
async function setup(steps: ReadonlyArray<unknown>) {
  const { call, db, fixture } = await employedApiFixture(
    "/",
    "",
    ["application_template:manage", "application:read:all"],
    3,
    {},
    createProcedureCandidatesTestContext,
  )
  const as = (index: number, path: string, body?: unknown, method?: "PUT") =>
    call(path, body, undefined, undefined, undefined, fixture.people[index]!, undefined, {}, method)
  const template = await as(3, templates, {
    code: "two.steps",
    name: "Request",
    category: "review",
    schema_json: { fields: [{ id: "amount", type: "number", required: true }] },
  })
  const workflow = await as(
    3,
    `${templates}/two.steps/workflow`,
    { version: 1, expected_revision: 0, steps },
    "PUT",
  )
  const submitted = await as(0, applications, {
    template_code: "two.steps",
    payload: { amount: 500 },
  })
  expect([template.status, workflow.status, submitted.status]).toEqual([201, 200, 201])
  const { id } = z.object({ id: z.number() }).parse(await submitted.json())
  const path = `${applications}/${id}`

  /** 申請者に見える今の段階を、番号の人が判断する。 */
  const decide = async (index: number, action: "approve" | "reject" = "approve") => {
    const { decision_target } = z
      .object({ decision_target: z.unknown() })
      .parse(await (await as(0, path)).json())
    const decided = await as(index, `${path}/${action}`, { decision_target, comment: "Reviewed" })
    return { status: decided.status, body: await decided.json() }
  }

  const reassign = (index: number) =>
    as(3, `${path}/reassign-workflow-step`, {
      candidate_employee_ids: [fixture.people[index]!.employeeId],
      reason: "Repair",
    })

  const delegate = (from: number, to: number) =>
    as(from, "company/approval-delegations", {
      delegate_employee_code: `REVIEWER_${to}`,
      starts_at: fixture.at.toISOString(),
      ends_at: new Date(fixture.at.getTime() + 600_000).toISOString(),
    })

  /** 判断を待っている段階の、判断できる人と、外した人。 */
  const current = async () => {
    const people = async (table: string, column: string) =>
      (
        await db
          .prepare(
            `SELECT person.${column} AS account_id FROM ${table} person
             JOIN system_decision_tasks task
               ON task.case_id = person.case_id AND task.task_key = person.task_key AND task.round = person.round
             WHERE task.outcome IS NULL`,
          )
          .all<{ account_id: string }>()
      ).results
        .map((row) => fixture.people.findIndex((each) => each.accountId === row.account_id))
        .toSorted((left, right) => left - right)
    return {
      key: await db
        .prepare("SELECT task_key FROM system_decision_tasks WHERE outcome IS NULL")
        .first<string>("task_key"),
      candidates: await people("system_decision_task_candidates", "candidate_account_id"),
      excluded: await people("system_decision_task_exclusions", "excluded_account_id"),
    }
  }
  return { as, path, id, at: fixture.at, decide, reassign, delegate, current }
}

const pending = { status: 200, body: { status: "pending" } }
const approved = { status: 200, body: { status: "approved" } }
const forbidden = { status: 403, body: { code: "forbidden" } }

test("前の段階で判断した人を外す段階は、残りの人だけが判断できる", async () => {
  const f = await setup([stepOf("first", [1, 2]), stepOf("second", [1, 2], exclusive)])

  expect(await f.decide(1)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [2], excluded: [0, 1] })
  expect(await f.decide(1)).toMatchObject(forbidden)
  expect(await f.decide(2)).toMatchObject(approved)
})

test("外すと決めていない段階は、前の段階で判断した人が続けて判断できる", async () => {
  const f = await setup([stepOf("first", [1, 2]), stepOf("second", [1, 2])])

  expect(await f.decide(1)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [1, 2], excluded: [0] })
  expect(await f.decide(1)).toMatchObject(approved)
})

test("責任者の合議の段階からも、前の段階で判断した人を外す", async () => {
  const f = await setup([
    stepOf("first", [1]),
    stepOf("second", [], {
      ...exclusive,
      rejection_behavior: "reject",
      governance_authority: committee,
    }),
  ])

  expect(await f.decide(1)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [2, 3], excluded: [0, 1] })
  expect(await f.decide(1)).toMatchObject(forbidden)
  expect(await f.decide(2)).toMatchObject(pending)
  expect(await f.decide(3)).toMatchObject(approved)
})

test("代理で判断した段階の次は、代理人も委ねた人も外し、ほかの人の代理としても判断させない", async () => {
  const f = await setup([stepOf("first", [1]), stepOf("second", [1, 2, 3], exclusive)])
  expect((await f.delegate(1, 3)).status).toBe(201)
  expect((await f.delegate(2, 3)).status).toBe(201)

  expect(await f.decide(3)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [2], excluded: [0, 1, 3] })
  expect(await f.decide(1)).toMatchObject(forbidden)
  expect(await f.decide(3)).toMatchObject(forbidden)
  expect(await f.decide(2)).toMatchObject(approved)
})

test("付け替えた段階で判断した人も次の段階から外し、外した人へ付け替えても判断させない", async () => {
  const f = await setup([stepOf("first", [1, 2]), stepOf("second", [1, 2], exclusive)])
  expect((await f.reassign(2)).status).toBe(200)

  expect(await f.decide(2)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [1], excluded: [0, 2] })
  expect((await f.reassign(2)).status).toBe(200)
  expect(await f.decide(2)).toMatchObject(forbidden)
})

test.each([
  ["残る人が居ない", [1], {}],
  ["必要な人数に足りない", [1, 2], { approval_mode: "minimum", minimum_approvals: 2 }],
])(
  "外すと次の段階に%sときは、段階を閉じる承認を何も残さずに断る",
  async (_, approvers, settings) => {
    const f = await setup([
      stepOf("first", [1, 3]),
      stepOf("second", approvers, { ...exclusive, ...settings }),
    ])

    expect(await f.decide(1)).toMatchObject({
      status: 422,
      body: { code: "workflow_unresolvable" },
    })
    expect(await f.current()).toEqual({ key: "first", candidates: [1, 3], excluded: [0] })
    // 次の段階で判断しない人が閉じれば進む。
    expect(await f.decide(3)).toMatchObject(pending)
    expect(await f.current()).toEqual({ key: "second", candidates: approvers, excluded: [0, 3] })
  },
)

test("出し直した申請は、前の版で判断した人を外さない", async () => {
  const f = await setup([stepOf("first", [1, 2]), stepOf("second", [1, 2], exclusive)])
  await f.decide(1)
  expect(await f.decide(2, "reject")).toMatchObject(pending)
  expect((await f.as(0, `${f.path}/resubmit`, { payload: { amount: 500 } })).status).toBe(200)

  expect(await f.decide(2)).toMatchObject(pending)
  expect(await f.current()).toEqual({ key: "second", candidates: [1], excluded: [0, 2] })
  expect(await f.decide(1)).toMatchObject(approved)
})

test("一件の版だけを任せ、ほかの申請や出し直した版の閲覧と判断は任せない", async () => {
  const f = await setup([stepOf("first", [1])])
  const delegation = "company/approval-delegations"
  const application = { number: f.id, version: 1 }
  const body = {
    application,
    delegate_employee_code: "REVIEWER_2",
    starts_at: f.at.toISOString(),
    ends_at: new Date(f.at.getTime() + 600_000).toISOString(),
  }
  expect((await f.as(2, f.path)).status).toBe(403)
  expect((await f.as(1, delegation, { ...body, application: { number: f.id } })).status).toBe(400)
  expect(
    (await f.as(1, delegation, { ...body, application: { number: f.id, version: 2 } })).status,
  ).toBe(404)
  expect((await f.as(1, delegation, { ...body, template_code: "wrong" })).status).toBe(404)
  expect(
    (await f.as(1, delegation, { ...body, delegate_employee_code: "REVIEWER_0" })).status,
  ).toBe(404)
  expect((await f.as(0, delegation, body)).status).toBe(404)

  const created = await f.as(1, delegation, body)
  expect(created.status).toBe(201)
  expect(await created.json()).toMatchObject({ ...body, template_code: "two.steps" })
  for (const index of [1, 2]) {
    expect(await (await f.as(index, delegation)).json()).toMatchObject({
      data: [{ application, template_code: "two.steps", can_delete: index === 1 }],
    })
  }
  expect((await f.as(1, delegation, body)).status).toBe(409)
  expect(await (await f.as(2, f.path)).json()).toMatchObject({ can_decide: true })
  // 委任された人が同じ判断を別の人に回すことはできない。
  expect(
    (await f.as(2, delegation, { ...body, delegate_employee_code: "REVIEWER_3" })).status,
  ).toBe(404)
  const another = await f.as(0, applications, {
    template_code: "two.steps",
    payload: { amount: 500 },
  })
  const { id } = z.object({ id: z.number() }).parse(await another.json())
  expect((await f.as(2, `${applications}/${id}`)).status).toBe(403)
  expect(await f.decide(2, "reject")).toMatchObject(pending)
  expect((await f.as(0, `${f.path}/resubmit`, { payload: { amount: 500 } })).status).toBe(200)
  expect((await f.as(2, f.path)).status).toBe(403)
  expect(await f.decide(2)).toMatchObject(forbidden)
  expect((await f.as(1, delegation, body)).status).toBe(404)
  expect(await f.decide(1)).toMatchObject(approved)
})

test("代理を認めない段階は申請を指定した委任を断り、手続き全体を任せても代理には見せない", async () => {
  const f = await setup([stepOf("first", [1], { allow_delegation: false })])
  const result = await f.as(1, "company/approval-delegations", {
    application: { number: f.id, version: 1 },
    delegate_employee_code: "REVIEWER_2",
    starts_at: f.at.toISOString(),
    ends_at: new Date(f.at.getTime() + 600_000).toISOString(),
  })
  expect(result.status).toBe(404)
  expect((await f.delegate(1, 2)).status).toBe(201)
  expect((await f.as(2, f.path)).status).toBe(403)
  expect(await f.decide(2)).toMatchObject(forbidden)
  expect(await f.decide(1)).toMatchObject(approved)
})
