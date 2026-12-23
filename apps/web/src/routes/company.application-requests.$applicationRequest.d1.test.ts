import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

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
