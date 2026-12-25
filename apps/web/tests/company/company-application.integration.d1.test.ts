import { ResubmitApplication } from "@open-base/core/company/procedure/application/resubmit-application"
import { SubmitApplication } from "@open-base/core/company/procedure/application/submit-application"
import { WithdrawApplication } from "@open-base/core/company/procedure/application/withdraw-application"
import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"

const terms = {
  health_action: "designate",
  health_designation_id: "8d8f3c4e-3c52-4d0c-9a55-2f0b7c1f7a10",
  health_designation_revision: 1,
  health_terms: "terms",
}

async function setup() {
  const { call, db, fixture } = await employedApiFixture("/", "health", [], 0)
  const review = await prepareReview(fixture, call, "health_review")
  const [applicant, other] = [fixture.people[0]!, fixture.people[1]!]
  const depsOf = (database: D1Database) => {
    const context = { ...fixture.context, env: { ...fixture.context.env, DB: database } }
    return [context, { applications: new ApplicationWorkflowAdapter(context) }] as const
  }
  const submit = (
    changes: Partial<Parameters<SubmitApplication["execute"]>[0]> = {},
    database = db,
  ) =>
    new SubmitApplication(...depsOf(database)).execute({
      procedureKey: "health_review",
      completionOperationKey: null,
      payload: terms,
      applicant,
      seriesId: null,
      submittedAt: fixture.at,
      ...changes,
    })
  const resubmit = (number: number, person = applicant) =>
    new ResubmitApplication(...depsOf(db)).execute({
      number,
      payload: terms,
      applicant: person,
      resubmittedAt: fixture.at,
    })
  const withdraw = (number: number, person = applicant) =>
    new WithdrawApplication(...depsOf(db)).execute({
      number,
      accountId: person.accountId,
      withdrawnAt: fixture.at,
    })
  const submitted = async (changes: Parameters<typeof submit>[0] = {}) => {
    const application = await submit(changes)
    if (application instanceof Error) {
      throw application
    }
    return application.proposal
  }
  const total = () =>
    db.prepare("SELECT count(*) AS total FROM system_proposals").first<number>("total")
  return { db, review, applicant, other, submit, submitted, resubmit, withdraw, total }
}

test("同じ系列で送り直した申請は、先の申請を返す", async () => {
  const f = await setup()
  const seriesId = crypto.randomUUID()
  const first = await f.submitted({ seriesId })

  expect(await f.submitted({ seriesId })).toEqual(first)
  expect(await f.submit({ seriesId, completionOperationKey: "example.apply" })).toMatchObject({
    name: "ConflictError",
    code: "application_conflict",
  })
  // ほかの人が使った系列は、その人の申請を見せずに断る。
  expect(await f.submit({ seriesId, applicant: f.other })).toMatchObject({
    name: "ConflictError",
    code: "application_conflict",
  })
  expect(await f.total()).toBe(1)
})

test("申請を保存する直前に手続きの版が替わったら、何も残さずに競合を返し、送り直すと今の版で出る", async () => {
  const f = await setup()
  const database = interruptLocalD1(f.db, /insert into "system_proposals"/i, () =>
    f.db.batch([
      f.db.prepare(
        `INSERT INTO system_procedure_definition_revisions
           (procedure_key, revision, title, category, description, input_schema_json,
            decision_policy_json, completion_operation_key, created_by_account_id, created_at)
         SELECT procedure_key, revision + 1, title, category, description, input_schema_json,
           decision_policy_json, completion_operation_key, created_by_account_id, created_at + 1
         FROM system_procedure_definition_revisions WHERE procedure_key = 'health_review'
         ORDER BY revision DESC LIMIT 1`,
      ),
      f.db.prepare(
        `UPDATE system_procedure_definitions
         SET current_revision = current_revision + 1, updated_at = updated_at + 1
         WHERE key = 'health_review'`,
      ),
    ]),
  )

  expect(await f.submit({}, database)).toMatchObject({
    name: "ConflictError",
    code: "workflow_procedure_changed",
  })
  expect(await f.total()).toBe(0)
  const { procedureRevision } = await f.submitted()
  expect(procedureRevision).toBe(
    await f.db
      .prepare("SELECT current_revision AS n FROM system_procedure_definitions WHERE key = ?1")
      .bind("health_review")
      .first<number>("n"),
  )
})

test("保存できる大きさを超える本文は、413で断る", async () => {
  const f = await setup()
  const payload = { ...terms, health_terms: "a".repeat(1_000_000) }

  expect(await f.submit({ payload })).toMatchObject({
    name: "PayloadTooLargeError",
    code: "record_too_large",
  })
})

test("出し直しと取り下げは、無い申請、ほかの人の申請、合わない状態、承認の後の操作のある申請を断る", async () => {
  const f = await setup()
  const { number } = await f.submitted()

  for (const act of [f.resubmit, f.withdraw]) {
    expect(await act(999)).toMatchObject({ code: "application_not_found" })
    expect(await act(number, f.other)).toMatchObject({
      name: "ForbiddenError",
      code: "not_applicant",
    })
  }
  expect(await f.resubmit(number)).toMatchObject({ name: "ConflictError", code: "not_returned" })

  await f.db.batch([
    f.db.prepare("DROP TRIGGER system_procedure_definition_revisions_prevent_update"),
    f.db.prepare(
      `UPDATE system_procedure_definition_revisions SET completion_operation_key = 'example.apply'
       WHERE procedure_key = 'health_review'`,
    ),
  ])
  expect(await f.resubmit(number)).toMatchObject({
    code: "system_template_requires_dedicated_route",
  })
  expect(await f.withdraw(number)).toBe(true)
  expect(await f.withdraw(number)).toMatchObject({ name: "ConflictError", code: "not_pending" })
})
