import { expect, test } from "vitest"
import { z } from "zod"
import { decideSystemApplication } from "@/api/http/application-requests/decide-system-application"
import { reviseSystemApplication } from "@/api/http/application-requests/revise-system-application"
import { submitSystemAttachmentErasure } from "@/api/http/application-requests/submit-system-attachment-erasure"
import { withdrawSystemApplication } from "@/api/http/application-requests/withdraw-system-application"
import { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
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
  expect(await list.json()).toMatchObject({
    data: [{ id: f.application.id, applicant_id: null, applicant_name: "" }],
  })

  const reassigned = await f.as(3, `${f.application.id}/reassign-workflow-step`, {
    candidate_employee_ids: [f.fixture.people[1]!.employeeId, f.fixture.people[2]!.employeeId],
    reason: "Repair",
  })
  expect(reassigned.status).toBe(200)
})

type Fixture = Awaited<ReturnType<typeof employedApiFixture>>["fixture"]

/** 入口の実行し直しを通さずに、操作だけを呼ぶ実行環境。 */
function contextOf(fixture: Fixture, index: number, database = fixture.database) {
  const person = fixture.people[index]!
  return {
    env: { ...fixture.context.env, DB: database },
    var: {
      ...fixture.context.var,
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
  const decide = (action: "approve" | "reject", database?: D1Database) =>
    decideSystemApplication(contextOf(fixture, 1, database), {
      number: application.id,
      actorEmployeeId: fixture.people[1]!.employeeId,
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
  const database = interruptLocalD1(
    f.fixture.database,
    /^\s*SELECT\s+revision\s+FROM\s+company_organizations/,
    () => f.fixture.write([{ ...f.fixture.resources[0]!, revision: 2 }]),
  )

  expect(await f.decide("approve", database)).toMatchObject({
    name: "ConflictError",
    code: "authority_changed",
  })
})

test("出し直しと取り下げが重なったら、後の要求は競合を返す", async () => {
  const f = await setupOverlap()
  const input = {
    number: f.application.id,
    applicantId: f.fixture.people[0]!.employeeId,
    payload: terms,
    revisedAt: f.fixture.at,
    withdrawnAt: f.fixture.at,
    mode: "resubmit" as const,
  }
  expect(await f.decide("reject")).toEqual({ status: "pending" })

  const resubmit = (database?: D1Database) =>
    reviseSystemApplication(contextOf(f.fixture, 0, database), input)
  const overlapped = interruptLocalD1(f.fixture.database, /INSERT INTO system_proposals/, () =>
    resubmit(),
  )
  expect(await resubmit(overlapped)).toMatchObject({
    name: "ConflictError",
    code: "application_conflict",
  })

  const withdraw = (database?: D1Database) =>
    withdrawSystemApplication(contextOf(f.fixture, 0, database), input)
  const withdrawn = interruptLocalD1(f.fixture.database, /UPDATE system_decision_tasks/, () =>
    withdraw(),
  )
  expect(await withdraw(withdrawn)).toMatchObject({ name: "ConflictError", code: "not_pending" })
})

/** 消去の申請の様式と、消去できる添付を用意する。 */
async function setupErasure() {
  const { call, db, fixture } = await employedApiFixture("/", "health", ["personal_data:erase"], 0)
  await prepareReview(fixture, call, "privacy_erasure")
  const attachmentId = crypto.randomUUID()
  await db
    .prepare(
      `INSERT INTO system_attachments
         (id, owner_account_id, object_key, status, content_type, byte_size, file_name, plaintext_sha256,
          wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at)
       VALUES (?1, ?2, 'att/' || ?1, 'linked', 'application/pdf', 10, 'example.pdf', ?3, 'dek', 'dek-iv', 'content-iv', 1, 0)`,
    )
    .bind(attachmentId, fixture.people[3]!.accountId, "a".repeat(64))
    .run()
  return { call, fixture, attachmentId }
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
    applicantId: f.fixture.people[0]!.employeeId,
    templateCode: "privacy_erasure",
    requestId: crypto.randomUUID(),
    scope: { kind: "attachment", attachmentId: f.attachmentId },
    reason: "Requested by the owner",
    createdAt: f.fixture.at,
  }
  const submit = (database?: D1Database) =>
    submitSystemAttachmentErasure(contextOf(f.fixture, 0, database), input)
  const database = interruptLocalD1(f.fixture.database, /INSERT INTO system_proposals/, () =>
    submit(),
  )

  expect(await submit(database)).toMatchObject({ name: "ConflictError", code: "erasure_duplicate" })
  expect(await submit()).toMatchObject({ proposal: { seriesId: input.requestId } })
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
