import { expect, test, vi } from "vitest"
import { z } from "zod"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { captureMethod } from "@tests/capture-method"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

const templates = "company/application-templates"
const applications = "company/application-requests"
const title = { id: "title", type: "text", required: true }
const amount = { id: "amount", type: "number", required: false }

/** 一人目が必ず判断し、金額が大きいときだけ二人目も判断する様式を作る操作を用意する。 */
async function setup() {
  const { call, db, fixture } = await employedApiFixture(
    "/",
    "health",
    ["application_template:manage", "personal_data:erase"],
    0,
  )
  // 従業員番号を R1 から順に付ける。
  await prepareReview(fixture, call, "health_review")
  const send = (path: string, body: unknown, method?: "PUT", person = 0) =>
    call(
      path,
      body,
      undefined,
      undefined,
      undefined,
      fixture.people[person]!,
      undefined,
      {},
      method,
    )
  const create = (code: string, fields: ReadonlyArray<unknown>, completion?: string) =>
    send(templates, {
      code,
      name: "Request",
      category: "review",
      schema_json: { fields },
      completion_operation_key: completion,
    })
  const publishWorkflow = (code: string, field: string, revision = 0) =>
    send(
      `${templates}/${code}/workflow`,
      {
        version: 1,
        expected_revision: revision,
        steps: [
          { key: "first", name: "First", approvers: [{ type: "employee", employee_code: "R2" }] },
          {
            key: "second",
            name: "Second",
            approvers: [{ type: "employee", employee_code: "R3" }],
            conditions: [{ source: "payload", field, operator: "gt", value: 1000 }],
          },
        ],
      },
      "PUT",
    )
  const publishForm = (code: string, fields: ReadonlyArray<unknown>) =>
    send(
      `${templates}/${code}`,
      { name: "Request", category: "review", schema_json: { fields } },
      "PUT",
    )
  const submit = (code: string, payload: unknown) =>
    send(applications, { template_code: code, payload })
  const approve = async (submitted: Response) => {
    const application = z
      .object({ id: z.number(), decision_target: z.unknown() })
      .parse(await submitted.json())
    const decided = await send(
      `${applications}/${application.id}/approve`,
      { decision_target: application.decision_target, comment: "Reviewed" },
      undefined,
      1,
    )
    return decided.json()
  }
  const cases = () => db.prepare("SELECT count(*) AS total FROM system_cases").first("total")
  return { create, publishWorkflow, publishForm, submit, approve, cases }
}

test("条件の項目が無い申請は、段階を飛ばさずに断り、項目があれば条件どおりの段階を通る", async () => {
  const f = await setup()
  expect((await f.create("spending", [title, amount])).status).toBe(201)
  expect((await f.publishWorkflow("spending", "amount")).status).toBe(200)

  for (const payload of [{ title: "Example" }, { title: "Example", amount: null }]) {
    const refused = await f.submit("spending", payload)
    expect(refused.status).toBe(422)
    expect(await refused.json()).toMatchObject({
      code: "workflow_unresolvable",
      error: expect.stringContaining("amount"),
    })
  }
  expect(await f.cases()).toBe(0)

  const small = await f.submit("spending", { title: "Example", amount: 1000 })
  expect(await f.approve(small)).toMatchObject({ status: "approved" })
  const large = await f.submit("spending", { title: "Example", amount: 1001 })
  expect(await f.approve(large)).toMatchObject({ status: "pending" })
})

test("条件の項目が様式に無ければ、承認の流れも様式も公開しない", async () => {
  const f = await setup()
  await f.create("spending", [title, amount])

  const unknown = await f.publishWorkflow("spending", "total")
  expect(unknown.status).toBe(422)
  expect(await unknown.json()).toMatchObject({ code: "workflow_condition_field_unknown" })
  // 断った公開は版を進めない。
  expect((await f.publishWorkflow("spending", "amount")).status).toBe(200)

  const removed = await f.publishForm("spending", [title])
  expect(removed.status).toBe(422)
  expect(await removed.json()).toMatchObject({ code: "workflow_condition_field_unknown" })
  expect((await f.publishForm("spending", [title, { ...amount, required: true }])).status).toBe(200)
})

test("後の操作がある手続きの本文は業務が決めるので、条件の項目を様式と照らさない", async () => {
  const f = await setup()
  expect((await f.create("erasure", [], "system.attachment.erase")).status).toBe(201)

  expect((await f.publishWorkflow("erasure", "scope.attachment_count")).status).toBe(200)
})

test("最初の段階の候補が多すぎる申請は、何も残さずに断る", async () => {
  const f = await setup()
  await f.create("spending", [title, amount])
  await f.publishWorkflow("spending", "amount")
  const original = captureMethod(
    ResolveCompanyProcedureTask.prototype,
    "resolveCompanyProcedureTask",
  )
  const resolver = vi
    .spyOn(ResolveCompanyProcedureTask.prototype, "resolveCompanyProcedureTask")
    .mockImplementation(async function (this: ResolveCompanyProcedureTask, input) {
      const first = await original(this, input)
      if (first === null || first instanceof Error) {
        throw new Error("first task missing")
      }
      const candidates = Array.from({ length: 101 }, () => ({
        ...first.task.candidates[0]!,
        accountId: new AccountIdValue({ value: crypto.randomUUID() }).value,
      }))
      return { ...first, task: { ...first.task, candidates } }
    })

  const refused = await f.submit("spending", { title: "Example", amount: 1000 })
  resolver.mockRestore()

  expect(refused.status).toBe(422)
  expect(await refused.json()).toMatchObject({ code: "workflow_unresolvable" })
  expect(await f.cases()).toBe(0)
})
