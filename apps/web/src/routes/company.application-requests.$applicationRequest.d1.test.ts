import { expect, test } from "vitest"
import { z } from "zod"
import { decideSystemApplication } from "@/api/http/application-requests/decide-system-application"
import { submitSystemAttachmentErasure } from "@/api/http/application-requests/submit-system-attachment-erasure"
import { ResubmitApplication } from "@open-base/core/company/procedure/application/resubmit-application"
import { SubmitApplication } from "@open-base/core/company/procedure/application/submit-application"
import { WithdrawApplication } from "@open-base/core/company/procedure/application/withdraw-application"
import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { crowdDecisionTask } from "@tests/company/crowd-decision-task.test-support"
import { createProcedureCandidatesTestContext } from "@tests/company/procedure-candidates.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

/** 廃止した記録の保全の手続きで提出された、判断待ちの申請を作る。 */
async function setup() {
  const { call, db, fixture } = await employedApiFixture("/", "health", [], 0)
  const review = await prepareReview(fixture, call, "health_review")
  await db.batch([
    db.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
    db.prepare(
      `UPDATE system_procedure_definition_revisions
       SET decision_policy_json = replace(decision_policy_json, '"rejection_behavior":"return"', '"rejection_behavior":"reject"')
       WHERE procedure_key = 'health_review'`,
    ),
  ])
  const application = await review.submit({
    health_action: "designate",
    health_designation_id: crypto.randomUUID(),
    health_designation_revision: 1,
    health_terms: "terms",
  })
  await db
    .prepare(
      `UPDATE system_procedure_definition_revisions
       SET completion_operation_key = 'system.record.preserve' WHERE procedure_key = 'health_review'`,
    )
    .run()
  const path = `${review.applications}/${application.id}`
  const status = () =>
    db
      .prepare(
        `SELECT workflow_case.status AS status FROM system_cases workflow_case
         ORDER BY workflow_case.created_at DESC LIMIT 1`,
      )
      .first<string>("status")
  const attestations = () =>
    db.prepare("SELECT count(*) AS total FROM system_human_attestations").first<number>("total")
  const decide = (action: "approve" | "reject") =>
    call(
      `${path}/${action}`,
      { decision_target: application.decision_target, comment: "Reviewed" },
      undefined,
      undefined,
      undefined,
      fixture.people[1]!,
    )
  const withdraw = () =>
    call(
      path,
      undefined,
      undefined,
      undefined,
      undefined,
      fixture.people[0]!,
      undefined,
      {},
      "DELETE",
    )
  return { decide, withdraw, status, attestations }
}

test("同じキーで送り直した申請は増えず、ほかの人が使ったキーは断る", async () => {
  const { call, db, fixture } = await employedApiFixture("/", "health", [], 0)
  await prepareReview(fixture, call, "health_review")
  const submit = async (key: string, person = 0) => {
    const response = await call(
      "company/application-requests",
      { template_code: "health_review", payload: terms },
      key,
      undefined,
      undefined,
      fixture.people[person]!,
    )
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const key = crypto.randomUUID()
  const submitted = await submit(key)

  expect(submitted.status).toBe(201)
  expect(await submit(key)).toEqual(submitted)
  expect(await submit(key, 3)).toMatchObject({
    status: 409,
    body: { code: "application_conflict" },
  })
  expect((await submit("not-a-uuid")).status).toBe(400)
  expect(await db.prepare("SELECT id FROM system_proposal_series").raw()).toEqual([[key]])
})

test("廃止した記録の保全の申請は、承認を記録せずに断り、却下できる", async () => {
  const f = await setup()

  const approved = await f.decide("approve")
  expect(approved.status).toBe(409)
  expect(await approved.text()).toContain("completion_operation_unavailable")
  expect(await f.attestations()).toBe(0)
  expect(await f.status()).toBe("pending")

  const rejected = await f.decide("reject")
  expect(rejected.status).toBe(200)
  expect(await rejected.json()).toMatchObject({ status: "rejected" })
  expect(await f.attestations()).toBe(1)
  expect(await f.status()).toBe("rejected")
})

test("廃止した記録の保全の申請は、申請者が取り下げられる", async () => {
  const f = await setup()

  expect((await f.withdraw()).status).toBeLessThan(300)
  expect(await f.status()).toBe("cancelled")
})

/** 二人が判断する申請を出した後に、申請者を退職させるか、申請者のアカウントと従業員の対応を外す。 */
async function setupDepartedApplicant(departure: "retired" | "unlinked") {
  const { call, db, fixture, role } = await employedApiFixture(
    "/",
    "health",
    ["application:read:all", "application_template:manage"],
    0,
  )
  const review = await prepareReview(fixture, call, "health_review")
  const application = await review.submit(terms)
  const found = await new RevisionFixture({ database: db }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: [departure === "retired" ? "employment" : "account-employee-link"],
  })
  if (!found.ok) {
    throw found.cause
  }
  const record = found.resources.find(
    (resource) => resource.readText("employeeId") === fixture.people[0]!.employeeId,
  )!
  await fixture.write([
    {
      organizationId: record.organizationId,
      type: record.type,
      id: record.id,
      revision: record.revision + 1,
      effectiveFrom: record.effectiveFrom,
      effectiveTo: departure === "retired" ? fixture.resources[0]!.effectiveFrom : null,
      state: departure === "retired" ? "active" : "void",
      attributes: record.attributes,
    },
  ])
  await db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), fixture.people[3]!.accountId, role)
    .run()
  const as = (index: number, path: string, body?: unknown) =>
    call(
      `${review.applications}/${path}`,
      body,
      undefined,
      undefined,
      undefined,
      fixture.people[index]!,
    )
  const decide = (action: "approve" | "reject") =>
    as(1, `${application.id}/${action}`, {
      decision_target: application.decision_target,
      comment: "Reviewed",
    })
  return { db, fixture, application, as, decide }
}

test.each([
  ["retired", "employee"],
  ["unlinked", "employee"],
  ["unlinked", "direct_manager"],
] as const)(
  "申請者が居なくなった申請（%s、判断者は%s）は、読めて、承認は409で断り、却下で終わる",
  async (departure, approver) => {
    const f = await setupDepartedApplicant(departure)
    if (approver === "direct_manager") {
      await f.db.batch([
        f.db.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
        f.db.prepare(
          `UPDATE system_procedure_definition_revisions
           SET decision_policy_json = json_set(decision_policy_json, '$.workflow.steps[0].approvers', json('[{"type":"direct_manager"}]'))
           WHERE procedure_key = 'health_review'`,
        ),
      ])
    }

    expect((await f.as(1, String(f.application.id))).status).toBe(200)

    const approved = await f.decide("approve")
    expect(approved.status).toBe(409)
    expect(await approved.text()).toContain("applicant_inactive")

    // 差し戻しても直す人が居ないので、差し戻しの段階でも却下で終える。
    const rejected = await f.decide("reject")
    expect(await rejected.json()).toMatchObject({ status: "rejected" })
    expect(await f.db.prepare("SELECT status FROM system_cases").first("status")).toBe("rejected")
  },
)

test("対応の無い申請者の申請も、全体の一覧に載り、判断者を付け替えられる", async () => {
  const f = await setupDepartedApplicant("unlinked")

  const list = await f.as(3, "admin")
  expect(list.status).toBe(200)
  expect(((await list.clone().json()) as { data: unknown[] }).data[0]).not.toHaveProperty("payload")
  const contents = await f.as(3, "admin?include=payload")
  const detail = await f.as(3, String(f.application.id))
  expect(await contents.json()).toMatchObject({
    data: [{ payload: ((await detail.json()) as { payload: unknown }).payload }],
  })
  expect((await f.as(1, "admin?include=payload")).status).toBe(403)
  expect(await list.json()).toMatchObject({
    data: [{ id: f.application.id, applicant_id: null, applicant_name: "" }],
  })

  const reassigned = await f.as(3, `${f.application.id}/reassign-workflow-step`, {
    candidate_employee_ids: [f.fixture.people[1]!.employeeId, f.fixture.people[2]!.employeeId],
    reason: "Repair",
  })
  expect(reassigned.status).toBe(200)
})

/** 二人が判断する申請で、管理者が判断者を二度付け替えた後の状態を作る。差し戻す段階を却下の段階にもできる。 */
async function setupReassigned(
  key: "health_review" | "privacy_erasure" = "health_review",
  rejection: "return" | "reject" = "return",
) {
  const { call, db, fixture, role } = await employedApiFixture(
    "/",
    "health",
    ["application:read:all", "application_template:manage", "personal_data:erase"],
    0,
  )
  const review = await prepareReview(fixture, call, key)
  await db.batch([
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), fixture.people[3]!.accountId, role),
    db.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
    db
      .prepare(
        `UPDATE system_procedure_definition_revisions
         SET decision_policy_json = json_set(decision_policy_json, '$.workflow.steps[0].rejection_behavior', ?)`,
      )
      .bind(rejection),
  ])
  const as = (index: number, path: string, body?: unknown, method?: "DELETE" | "PUT") =>
    call(path, body, undefined, undefined, undefined, fixture.people[index]!, undefined, {}, method)
  const submitted =
    key === "health_review"
      ? await as(0, review.applications, { template_code: key, payload: terms })
      : await as(0, "company/personal-data-erasure-requests", {
          request_id: crypto.randomUUID(),
          template_code: key,
          reason: "Requested by the owner",
          target: { kind: "attachment", attachment_id: await insertAttachment(fixture) },
        })
  expect(submitted.status).toBe(201)
  const id = await db.prepare("SELECT number FROM system_proposal_numbers").first<number>("number")
  const path = `${review.applications}/${id}`
  for (const round of [2, 3]) {
    const reassigned = await as(3, `${path}/reassign-workflow-step`, {
      candidate_employee_ids: [fixture.people[1]!.employeeId, fixture.people[2]!.employeeId],
      reason: "Repair",
    })
    expect(await reassigned.json()).toMatchObject({ status: "pending", round })
  }
  /** 画面と同じく、判断者が読んだ判断の対象を添えて判断する。 */
  const decide = async (index: number, action: "approve" | "reject") => {
    const detail = z
      .object({ decision_target: z.unknown() })
      .parse(await (await as(index, path)).json())
    const decided = await as(index, `${path}/${action}`, { ...detail, comment: "Reviewed" })
    expect(decided.status).toBe(200)
    return decided.json()
  }
  const status = () => db.prepare("SELECT status FROM system_cases ORDER BY rowid").raw()
  return { id, path, as, decide, status, people: fixture.people, env: fixture.context.env }
}

test("判断者を付け替えた申請は、付け替えた後の判断者が全員承認すると承認で終わる", async () => {
  const f = await setupReassigned()

  expect(await f.decide(1, "approve")).toMatchObject({ status: "pending" })
  expect(await f.decide(2, "approve")).toMatchObject({ status: "approved" })
  expect(await f.status()).toEqual([["approved"]])
})

test("保存の直前に別の人が同じ段階を承認しても、入口が実行し直して二人の承認を数える", async () => {
  const f = await setupReassigned()
  const others: unknown[] = []
  Object.assign(f.env, {
    DB: interruptLocalD1(f.env.DB, /insert into "system_human_attestations"/i, async () =>
      others.push(await f.decide(2, "approve")),
    ),
  })

  expect(await f.decide(1, "approve")).toMatchObject({ status: "approved" })
  expect(others).toMatchObject([{ status: "pending" }])
  expect(await f.status()).toEqual([["approved"]])
})

test("同じ段階の別の承認との競合中に判断者が停止されたら、再試行でも残りの一票を受け付けない", async () => {
  const f = await setupReassigned()
  const detail = z
    .object({ decision_target: z.unknown() })
    .parse(await (await f.as(1, f.path)).json())
  const db = f.env.DB
  const count = () =>
    db.prepare("SELECT count(*) AS n FROM system_human_attestations").first<number>("n")
  let afterOther: number | null = null
  Object.assign(f.env, {
    DB: interruptLocalD1(db, /insert into "system_human_attestations"/i, async () => {
      expect(await f.decide(2, "approve")).toMatchObject({ status: "pending" })
      afterOther = await count()
      await db
        .prepare(
          "UPDATE system_accounts SET status='suspended', token_version=token_version+1, updated_at=updated_at+1 WHERE id=?",
        )
        .bind(f.people[1]!.accountId)
        .run()
    }),
  })
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await f.as(1, f.path + "/approve", { ...detail, comment: "Reviewed" })
    expect([401, 403, 409]).toContain(response.status)
    expect(afterOther).not.toBeNull()
    expect(await count()).toBe(afterOther)
    expect(await f.status()).toEqual([["pending"]])
  }
})

test("同じ判断の送り直しは、判断も監査も足さずに今の状態を返し、ほかの人の判断は断る", async () => {
  const f = await setupReassigned()
  const { decision_target } = z
    .object({ decision_target: z.record(z.string(), z.unknown()) })
    .parse(await (await f.as(1, f.path)).json())
  const decide = async (
    index: number,
    action: "approve" | "reject",
    comment = "Reviewed",
    target = decision_target,
  ) => {
    const response = await f.as(index, `${f.path}/${action}`, { decision_target: target, comment })
    return { status: response.status, body: await response.json() }
  }

  expect(await decide(1, "approve")).toEqual({ status: 200, body: { status: "pending" } })
  expect(await decide(1, "approve", "Again")).toEqual({ status: 200, body: { status: "pending" } })
  for (const other of [
    { task_round: 2 },
    { proposal_version: 2 },
    { proposal_digest: "0".repeat(64) },
  ]) {
    expect(await decide(1, "approve", "Again", { ...decision_target, ...other })).toMatchObject({
      status: 409,
      body: { code: "decision_target_changed" },
    })
  }
  expect(await decide(1, "reject")).toMatchObject({
    status: 409,
    body: { code: "already_decided" },
  })
  expect(await decide(2, "approve")).toEqual({ status: 200, body: { status: "approved" } })
  expect(await decide(1, "approve")).toEqual({ status: 200, body: { status: "approved" } })
  expect(await decide(3, "approve")).toMatchObject({
    status: 409,
    body: { code: "already_decided" },
  })

  const audits = await f.env.DB.prepare(
    `SELECT event.action, event.actor_account_id AS actor, event.reason_code AS reason,
       json_extract(event.metadata_json, '$.number') AS number,
       json_extract(event.metadata_json, '$.round') AS round,
       json_extract(event.metadata_json, '$.status') AS status
     FROM system_audit_events AS event
     JOIN system_proposal_series AS series ON series.id = event.target_id
     WHERE event.target_type = 'application' AND event.action = 'application.decided'
     ORDER BY event.rowid`,
  ).all()
  const decided = { action: "application.decided", reason: "approve", number: f.id, round: 3 }
  expect(audits.results).toEqual([
    { ...decided, actor: f.people[1]!.accountId, status: "pending" },
    { ...decided, actor: f.people[2]!.accountId, status: "approved" },
  ])
  expect(
    await f.env.DB.prepare("SELECT comment FROM system_human_attestations ORDER BY rowid").raw(),
  ).toEqual([["Reviewed"], ["Reviewed"]])
})

test.each([
  { name: "判断", index: 1, statement: /insert into "system_human_attestations"/i },
  { name: "取り下げ", index: 0, statement: /update "system_cases"/i },
])("保存の直前にサインインが無効になった人の操作は残らない: $name", async (props) => {
  const f = await setupReassigned()
  const { decision_target } = z
    .object({ decision_target: z.unknown() })
    .parse(await (await f.as(1, f.path)).json())
  Object.assign(f.env, {
    DB: interruptLocalD1(f.env.DB, props.statement, () =>
      f.env.DB.prepare("UPDATE system_accounts SET token_version = token_version + 1 WHERE id = ?")
        .bind(f.people[props.index]!.accountId)
        .run(),
    ),
  })

  const refused =
    props.index === 0
      ? await f.as(0, f.path, undefined, "DELETE")
      : await f.as(1, `${f.path}/approve`, { decision_target, comment: null })
  expect(refused.status).toBe(403)
  expect(await f.status()).toEqual([["pending"]])
  expect(await f.env.DB.prepare("SELECT 1 FROM system_human_attestations").raw()).toEqual([])
})

/** 三人が揃うと過半数で決まる合議の後に、名指しの一人が判断する申請を出す。 */
async function setupCommittee() {
  const { call, db, fixture } = await employedApiFixture(
    "/",
    "health",
    ["application:read:all", "application_template:manage"],
    0,
  )
  const nameFinalApprover = async (employeeCode: string) => {
    const found = await new RevisionFixture({ database: db }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["employee"],
      ids: [fixture.people[1]!.employeeId],
    })
    if (!found.ok) {
      throw found.cause
    }
    const employee = found.resources[0]!
    await fixture.write([
      {
        organizationId: employee.organizationId,
        type: employee.type,
        id: employee.id,
        state: employee.state,
        effectiveFrom: employee.effectiveFrom,
        effectiveTo: employee.effectiveTo,
        revision: employee.revision + 1,
        attributes: { ...employee.attributes, employeeCode },
      },
    ])
  }
  await nameFinalApprover("FINAL")
  const body = fixture.resources.find((resource) => resource.type === "collective-body")!
  await fixture.write([
    { ...body, revision: 2, attributes: { ...body.attributes, quorumValue: 3 } },
  ])
  const templates = "company/application-templates"
  const saved = [
    await call(templates, {
      code: "committee.review",
      name: "Review",
      category: "review",
      schema_json: { fields: [{ id: "amount", type: "number", required: true }] },
    }),
    await call(
      `${templates}/committee.review/workflow`,
      {
        version: 1,
        expected_revision: 0,
        steps: [
          {
            key: "committee",
            name: "Committee",
            approvers: [],
            governance_authority: fixture.step.governance_authority,
          },
          {
            key: "final",
            name: "Final",
            approvers: [{ type: "employee", employee_code: "FINAL" }],
          },
        ],
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "PUT",
    ),
  ]
  expect(saved.map((response) => response.status)).toEqual([201, 200])
  const submitted = await call("company/application-requests", {
    template_code: "committee.review",
    payload: { amount: 500 },
  })
  expect(submitted.status).toBe(201)
  const application = z
    .object({ id: z.number(), decision_target: z.unknown() })
    .parse(await submitted.json())
  const decide = (person: number, action: "approve" | "reject") =>
    call(
      `company/application-requests/${application.id}/${action}`,
      { decision_target: application.decision_target, comment: "Reviewed" },
      undefined,
      undefined,
      undefined,
      fixture.people[person]!,
    )
  const steps = async () =>
    (await db.prepare("SELECT task_key, outcome FROM system_decision_tasks ORDER BY rowid").all())
      .results
  return { decide, steps, nameFinalApprover, env: fixture.context.env }
}

test("合議の最後の反対票で段階が承認に決まっても、次の段階を飛ばさない", async () => {
  const f = await setupCommittee()
  await f.decide(1, "approve")
  await f.decide(2, "approve")

  const decided = await f.decide(3, "reject")

  expect(decided.status).toBe(200)
  expect(await decided.json()).toMatchObject({ status: "pending" })
  expect(await f.steps()).toEqual([
    { task_key: "committee", outcome: "approved" },
    { task_key: "final", outcome: null },
  ])
})

test("合議の最後の反対票で段階が承認に決まるときに、次の判断者が居なければ何も残さずに断る", async () => {
  const f = await setupCommittee()
  await f.decide(1, "approve")
  await f.decide(2, "approve")
  await f.nameFinalApprover("RENAMED")

  const decided = await f.decide(3, "reject")

  expect(decided.status).toBe(422)
  expect(await decided.text()).toContain("workflow_unresolvable")
  expect(await f.steps()).toEqual([{ task_key: "committee", outcome: null }])
})

test("次の段階の候補が多すぎるときは、段階を閉じる承認を何も残さずに断る", async () => {
  const f = await setupCommittee()
  await f.decide(1, "approve")
  await f.decide(2, "approve")
  const resolver = crowdDecisionTask()

  const decided = await f.decide(3, "approve")
  resolver.mockRestore()

  expect(decided.status).toBe(422)
  expect(await decided.text()).toContain("workflow_unresolvable")
  expect(await f.steps()).toEqual([{ task_key: "committee", outcome: null }])
})

test("条件の項目が無いまま出してあった申請は、段階を閉じる承認を断り、却下で終わる", async () => {
  const f = await setupOverlap()
  await f.fixture.database.batch([
    f.fixture.database.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
    f.fixture.database.prepare(
      `UPDATE system_procedure_definition_revisions
       SET decision_policy_json = json_set(
         decision_policy_json, '$.workflow.steps[1]', json_set(
           json_extract(decision_policy_json, '$.workflow.steps[0]'), '$.key', 'second',
           '$.conditions', json('[{"source":"payload","field":"amount","operator":"gt","value":1000}]')))
       WHERE procedure_key = 'health_review'`,
    ),
  ])

  expect(await f.decide("approve")).toMatchObject({ status: "pending" })
  expect(await f.decide("approve", undefined, 2)).toMatchObject({
    name: "UnprocessableError",
    code: "workflow_unresolvable",
  })
  expect(await f.decide("reject", undefined, 2)).toMatchObject({ status: "pending" })
})

test("実行し直しても別の判断と重なったら、判断済みではなく対象が変わったと返す", async () => {
  const f = await setupCommittee()
  const database = f.env.DB
  const others = [1, 2]
  Object.assign(f.env, {
    DB: interruptLocalD1(
      database,
      /insert into "system_human_attestations"/i,
      () => {
        Object.assign(f.env, { DB: database })
        return f.decide(others.shift()!, "approve")
      },
      2,
    ),
  })

  const refused = await f.decide(3, "approve")

  expect(refused.status).toBe(409)
  expect(await refused.json()).toMatchObject({ code: "decision_target_changed" })
  expect(await f.steps()).toEqual([{ task_key: "committee", outcome: null }])
  expect((await f.decide(3, "approve")).status).toBe(200)
  expect(await f.steps()).toEqual([
    { task_key: "committee", outcome: "approved" },
    { task_key: "final", outcome: null },
  ])
})

test("判断者を付け替えた消去の申請は、承認の後に実行まで進む", async () => {
  const f = await setupReassigned("privacy_erasure")

  await f.decide(1, "approve")
  expect(await f.decide(2, "approve")).toMatchObject({ status: "approved" })
  const executed = await f.as(3, `company/personal-data-erasure-requests/${f.id}/execute`, {})
  expect(await executed.json()).toMatchObject({ status: "destroyed" })
  expect(await f.status()).toEqual([["executed"]])
})

test("判断者を付け替えた申請は、却下、差し戻しと出し直し、取り下げもできる", async () => {
  const rejected = await setupReassigned("health_review", "reject")
  expect(await rejected.decide(1, "reject")).toMatchObject({ status: "rejected" })
  expect(await rejected.status()).toEqual([["rejected"]])

  const returned = await setupReassigned()
  await returned.decide(1, "reject")
  expect(await returned.status()).toEqual([["returned"]])
  expect((await returned.as(0, `${returned.path}/resubmit`, { payload: terms })).status).toBe(200)
  expect(await returned.status()).toEqual([["returned"], ["pending"]])

  const withdrawn = await setupReassigned()
  expect((await withdrawn.as(0, withdrawn.path, undefined, "DELETE")).status).toBeLessThan(300)
  expect(await withdrawn.status()).toEqual([["cancelled"]])
})

test("差し戻した後に手続きを直しても、直した後の判断者で出し直せる", async () => {
  const f = await setupReassigned()
  await f.decide(1, "reject")
  const revised = await f.as(
    3,
    "company/application-templates/health_review/workflow",
    {
      version: 1,
      expected_revision: 1,
      steps: [
        { key: "review", name: "Review", approvers: [{ type: "employee", employee_code: "R3" }] },
      ],
    },
    "PUT",
  )
  expect(revised.status).toBe(200)

  const resubmitted = await f.as(0, `${f.path}/resubmit`, { payload: terms })
  expect(resubmitted.status).toBe(200)
  expect(await f.status()).toEqual([["returned"], ["pending"]])
  expect(await f.decide(2, "approve")).toMatchObject({ status: "approved" })
})

test("出し直す前の版は、申請者、判断した人、全ての申請を読む人だけが、版を指定して読める", async () => {
  const f = await setupReassigned()
  await f.decide(1, "reject")
  const steps = [
    { key: "review", name: "Review", approvers: [{ type: "employee", employee_code: "R3" }] },
  ]
  await f.as(
    3,
    "company/application-templates/health_review/workflow",
    { version: 1, expected_revision: 1, steps },
    "PUT",
  )
  await f.as(0, `${f.path}/resubmit`, { payload: { ...terms, health_terms: "revised" } })
  await f.env.DB.prepare(
    `UPDATE system_role_bindings SET revoked_at = created_at
     WHERE account_id = (SELECT created_by_account_id FROM system_cases LIMIT 1)`,
  ).run()

  for (const index of [0, 1, 3]) {
    const previous = await f.as(index, `${f.path}?version=1`)
    expect(await previous.json()).toMatchObject({
      id: f.id,
      payload: terms,
      status: "pending",
      current_step: "returned:review",
      can_decide: false,
      decision_target: { proposal_version: 1 },
      workflow: { returned: true, approvals: [{ action: "return" }] },
    })
  }
  // 出し直した版で判断する人でも、判断していない前の版は読めない。
  expect((await f.as(2, `${f.path}?version=1`)).status).toBe(403)
  expect(await (await f.as(2, f.path)).json()).toMatchObject({
    payload: { health_terms: "revised" },
    can_decide: true,
    decision_target: { proposal_version: 2 },
  })
  expect((await f.as(0, `${f.path}?version=3`)).status).toBe(404)
  expect((await f.as(0, `${f.path}?version=0`)).status).toBe(400)

  const withdrawn = await f.as(0, f.path, undefined, "DELETE")
  expect(withdrawn.status, await withdrawn.text()).toBe(204)
  expect((await f.as(0, f.path)).status).toBe(404)
  expect(await (await f.as(0, `${f.path}?version=2`)).json()).toMatchObject({
    status: "withdrawn",
    can_decide: false,
  })
})

type Fixture = Awaited<ReturnType<typeof employedApiFixture>>["fixture"]

/** 入口の実行し直しを通さずに、操作だけを呼ぶ実行環境。 */
function contextOf(fixture: Fixture, index: number, database = fixture.database) {
  const person = fixture.people[index]!
  return {
    env: { ...fixture.context.env, DB: database },
    var: {
      ...fixture.context.var,
      requireCompanyAccess: async () => ({
        ...fixture.context.var.revisions.access,
        accountId: person.accountId,
      }),
      session: new CompanySessionValue({
        ...person,
        employmentStatus: "ACTIVE",
        permissions: new Set<string>(),
        roleKeys: [],
      }),
      bearerReadAuthentication: {
        accountId: person.accountId,
        tokenVersion: 0,
        issuedAtMs: fixture.at.getTime(),
        expiresAtMs: fixture.at.getTime() + 86_400_000,
        machineCredentialId: null,
        identityBindingId: null,
        sessionFamilyId: null,
      },
    },
  }
}

const terms = {
  health_action: "designate",
  health_designation_id: "8d8f3c4e-3c52-4d0c-9a55-2f0b7c1f7a10",
  health_designation_revision: 1,
  health_terms: "terms",
}

test("申請の本文付き全社一覧ではバイト数の上限を超えたら分割して読める", async () => {
  const { call, fixture } = await employedApiFixture("/", "health", ["application:read:all"])
  const review = await prepareReview(fixture, call, "health_review")
  const large = "例".repeat(80000)
  for (let index = 0; index < 4; index++) {
    await review.submit({ ...terms, health_terms: large + index })
  }
  const path = review.applications + "/admin"
  expect((await call(path)).status).toBe(200)
  expect((await call(path + "?include=payload")).status).toBe(413)
  const page = await call(path + "?include=payload&limit=1")
  expect(page.status).toBe(200)
  expect(await page.json()).toMatchObject({
    total: 4,
    data: [{ payload: { health_terms: expect.stringContaining(large) } }],
  })
})

async function setupOverlap() {
  const { call, fixture } = await employedApiFixture("/", "health", [], 0)
  const review = await prepareReview(fixture, call, "health_review")
  const application = await review.submit(terms)
  const target = z
    .object({
      proposal_version: z.number(),
      proposal_digest: z.string(),
      task_key: z.string(),
      task_round: z.number(),
    })
    .parse(application.decision_target)
  const decide = (action: "approve" | "reject", database?: D1Database, index = 1) =>
    decideSystemApplication(contextOf(fixture, index, database), {
      number: application.id,
      session: contextOf(fixture, index).var.session,
      action,
      decisionTarget: {
        proposalVersion: target.proposal_version,
        proposalDigest: target.proposal_digest,
        taskKey: target.task_key,
        taskRound: target.task_round,
      },
      comment: null,
      decidedAt: fixture.at,
    })
  return { fixture, application, decide }
}

test("判断の途中で会社の版が進んだら、権限の不足ではなく競合を返す", async () => {
  const f = await setupOverlap()
  const database = interruptLocalD1(f.fixture.database, /company_resource_effective_periods/, () =>
    f.fixture.write([{ ...f.fixture.resources[0]!, revision: 2 }]),
  )

  expect(await f.decide("approve", database)).toMatchObject({
    name: "ConflictError",
    code: "authority_changed",
  })
})

test("申請を出す途中で会社の版が進んだら、申請を残さずに競合を返す", async () => {
  const f = await setupOverlap()
  const database = interruptLocalD1(
    f.fixture.database,
    /insert into "system_proposal_series"/i,
    () => f.fixture.write([{ ...f.fixture.resources[0]!, revision: 2 }]),
  )
  const context = contextOf(f.fixture, 0, database)

  expect(
    await new SubmitApplication(context, {
      applications: new ApplicationWorkflowAdapter(context),
    }).execute({
      procedureKey: "health_review",
      completionOperationKey: null,
      payload: terms,
      applicant: f.fixture.people[0]!,
      seriesId: null,
      submittedAt: f.fixture.at,
    }),
  ).toMatchObject({ name: "ConflictError", code: "authority_changed" })
  expect(
    await f.fixture.database
      .prepare("SELECT count(*) AS total FROM system_proposals")
      .first("total"),
  ).toBe(1)
})

test("出し直しと取り下げが重なったら、後の要求は競合を返す", async () => {
  const f = await setupOverlap()
  const applicant = f.fixture.people[0]!
  expect(await f.decide("reject")).toMatchObject({ status: "pending" })

  const resubmit = (database?: D1Database) => {
    const context = contextOf(f.fixture, 0, database)
    return new ResubmitApplication(context, {
      applications: new ApplicationWorkflowAdapter(context),
    }).execute({
      number: f.application.id,
      payload: terms,
      applicant,
      resubmittedAt: f.fixture.at,
    })
  }
  const overlapped = interruptLocalD1(f.fixture.database, /insert into "system_proposals"/i, () =>
    resubmit(),
  )
  expect(await resubmit(overlapped)).toMatchObject({
    name: "ConflictError",
    code: "application_conflict",
  })

  const withdraw = (database?: D1Database) => {
    const context = contextOf(f.fixture, 0, database)
    return new WithdrawApplication(context, {
      applications: new ApplicationWorkflowAdapter(context),
    }).execute({
      number: f.application.id,
      accountId: applicant.accountId,
      withdrawnAt: f.fixture.at,
    })
  }
  const withdrawn = interruptLocalD1(f.fixture.database, /update "system_decision_tasks"/i, () =>
    withdraw(),
  )
  expect(await withdraw(withdrawn)).toMatchObject({ name: "ConflictError", code: "not_pending" })
})

/** 消去できる添付を一つ置く。 */
async function insertAttachment(fixture: Fixture) {
  const attachmentId = crypto.randomUUID()
  await fixture.database
    .prepare(
      `INSERT INTO system_attachments
         (id, owner_account_id, object_key, status, content_type, byte_size, file_name, plaintext_sha256,
          wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at)
       VALUES (?1, ?2, 'att/' || ?1, 'linked', 'application/pdf', 10, 'example.pdf', ?3, 'dek', 'dek-iv', 'content-iv', 1, 0)`,
    )
    .bind(attachmentId, fixture.people[3]!.accountId, "a".repeat(64))
    .run()
  return attachmentId
}

/** 消去の申請の様式と、消去できる添付を用意する。 */
async function setupErasure() {
  const { call, fixture } = await employedApiFixture("/", "health", ["personal_data:erase"], 0)
  await prepareReview(fixture, call, "privacy_erasure")
  return { call, fixture, attachmentId: await insertAttachment(fixture) }
}

test.each([
  ["0B7E2C1A-1111-4111-8111-AAAAAAAAAAAA", 400],
  ["00000000-0000-0000-0000-000000000000", 400],
  ["ffffffff-ffff-ffff-ffff-ffffffffffff", 400],
  ["0b7e2c1a-1111-4111-8111-aaaaaaaaaaaa", 201],
])("消去の申請の request_id が %s なら%iを返す", async (requestId, status) => {
  const f = await setupErasure()
  const response = await f.call("company/personal-data-erasure-requests", {
    request_id: requestId,
    template_code: "privacy_erasure",
    reason: "Requested by the owner",
    target: { kind: "attachment", attachment_id: f.attachmentId },
  })
  expect(response.status).toBe(status)
})

test("同じ添付への消去の申請が重なったら、後の要求は重複の競合を返す", async () => {
  const f = await setupErasure()
  const input = {
    applicant: contextOf(f.fixture, 0).var.session,
    templateCode: "privacy_erasure",
    requestId: crypto.randomUUID(),
    scope: { kind: "attachment", attachmentId: f.attachmentId },
    reason: "Requested by the owner",
    createdAt: f.fixture.at,
  }
  const submit = (database?: D1Database) =>
    submitSystemAttachmentErasure(contextOf(f.fixture, 0, database), input)
  const database = interruptLocalD1(f.fixture.database, /insert into "system_proposals"/i, () =>
    submit(),
  )

  expect(await submit(database)).toMatchObject({ name: "ConflictError", code: "erasure_duplicate" })
  expect(await submit()).toMatchObject({ proposal: { seriesId: input.requestId } })
})

test("消去の申請を取り下げると、同じ添付の消去を申請し直せる", async () => {
  const f = await setupErasure()
  const submit = () =>
    f.call("company/personal-data-erasure-requests", {
      request_id: crypto.randomUUID(),
      template_code: "privacy_erasure",
      reason: "Requested by the owner",
      target: { kind: "attachment", attachment_id: f.attachmentId },
    })
  const { application_id } = z
    .object({ application_id: z.number() })
    .parse(await (await submit()).json())
  const duplicated = await submit()
  expect([duplicated.status, await duplicated.json()]).toMatchObject([
    409,
    { code: "erasure_duplicate" },
  ])

  const withdrawn = await f.call(
    `company/application-requests/${application_id}`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(withdrawn.status).toBe(204)
  expect((await submit()).status).toBe(201)
})

test("合議の最後の反対票で承認に決まっても、反対した人の要求では消去せず、承認した人の送り直しで進む", async () => {
  const { call, fixture, role } = await employedApiFixture(
    "/",
    "health",
    ["personal_data:erase"],
    0,
  )
  await prepareReview(fixture, call, "privacy_erasure")
  const attachmentId = await insertAttachment(fixture)
  const db = fixture.database
  const body = fixture.resources.find((resource) => resource.type === "collective-body")!
  const assignment = fixture.resources.find(
    (resource) => resource.type === "responsibility-assignment",
  )!
  await fixture.write([
    { ...body, revision: 2, attributes: { ...body.attributes, quorumValue: 3 } },
    {
      ...assignment,
      revision: 2,
      attributes: { ...assignment.attributes, authorityScopeId: null },
    },
  ])
  const step = {
    ...fixture.step,
    governance_authority: { ...fixture.step.governance_authority, scope: null },
  }
  await db.batch([
    db.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
    db
      .prepare(
        `UPDATE system_procedure_definition_revisions
         SET decision_policy_json = json_set(decision_policy_json, '$.workflow.steps', json(?))`,
      )
      .bind(JSON.stringify([step])),
    ...fixture.people
      .slice(1)
      .map((person) =>
        db
          .prepare(
            "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
          )
          .bind(crypto.randomUUID(), person.accountId, role),
      ),
  ])
  const as = (index: number, path: string, record?: unknown) =>
    call(path, record, undefined, undefined, undefined, fixture.people[index]!)
  const submitted = await as(0, "company/personal-data-erasure-requests", {
    request_id: crypto.randomUUID(),
    template_code: "privacy_erasure",
    reason: "Requested by the owner",
    target: { kind: "attachment", attachment_id: attachmentId },
  })
  const { application_id } = z.object({ application_id: z.number() }).parse(await submitted.json())
  const path = `company/application-requests/${application_id}`
  const { decision_target } = z
    .object({ decision_target: z.unknown() })
    .parse(await (await as(1, path)).json())
  const decide = async (index: number, action: "approve" | "reject") => {
    const response = await as(index, `${path}/${action}`, { decision_target, comment: "Reviewed" })
    return [
      response.status,
      await response.json(),
      await db.prepare("SELECT status FROM system_cases").first<string>("status"),
    ]
  }

  expect(await decide(1, "approve")).toEqual([200, { status: "pending" }, "pending"])
  expect(await decide(2, "approve")).toEqual([200, { status: "pending" }, "pending"])
  expect(await decide(3, "reject")).toEqual([200, { status: "approved" }, "approved"])
  expect(await decide(3, "reject")).toEqual([200, { status: "approved" }, "approved"])
  expect(await decide(1, "approve")).toEqual([200, { status: "approved" }, "executed"])
})

test("消去の申請も、申請した人の上長が判断できる", async () => {
  const { call, fixture } = await employedApiFixture(
    "/",
    "",
    ["application_template:manage", "personal_data:erase"],
    0,
    {},
    async (database) => {
      const company = await createProcedureCandidatesTestContext(database)
      await company.write([
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "reporting-relation",
          id: "report:applicant",
          revision: 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(company.resources[0]!.effectiveFrom),
          effectiveTo: null,
          attributes: {
            employeeId: company.creator.employeeId,
            managerEmployeeId: company.reviewer.employeeId,
            organizationUnitId: company.organizationUnitId,
          },
        },
      ])
      return company
    },
  )
  const put = (path: string, body: unknown) =>
    call(path, body, undefined, undefined, undefined, undefined, undefined, {}, "PUT")
  const responses = [
    await call("company/application-templates", {
      code: "erasure",
      name: "Erasure",
      category: "review",
      schema_json: { fields: [] },
      completion_operation_key: "system.attachment.erase",
    }),
    await put("company/application-templates/erasure/workflow", {
      version: 1,
      expected_revision: 0,
      steps: [{ key: "review", name: "Review", approvers: [{ type: "direct_manager" }] }],
    }),
    await call("company/personal-data-erasure-requests", {
      request_id: crypto.randomUUID(),
      template_code: "erasure",
      reason: "Requested by the owner",
      target: { kind: "attachment", attachment_id: await insertAttachment(fixture) },
    }),
  ]
  expect(responses.map((response) => response.status)).toEqual([201, 200, 201])

  const path = "company/application-requests/1"
  const { decision_target } = z
    .object({ decision_target: z.unknown() })
    .parse(await (await call(path)).json())
  const approved = await call(
    `${path}/approve`,
    { decision_target, comment: "Reviewed" },
    undefined,
    undefined,
    undefined,
    fixture.people[1]!,
  )
  expect(await approved.json()).toMatchObject({ status: "approved" })
})

test.each([
  ["overtime", 201],
  ["a".repeat(100), 201],
  ["a".repeat(101), 400],
  ["Overtime", 400],
  ["残業申請", 400],
])("申請の様式の code が %s なら%iを返す", async (code, status) => {
  const { call } = await employedApiFixture("/", "health", ["application_template:manage"], 0)
  const response = await call("company/application-templates", {
    code,
    name: "Overtime",
    category: "Attendance",
    schema_json: { fields: [] },
  })
  expect(response.status).toBe(status)
})
