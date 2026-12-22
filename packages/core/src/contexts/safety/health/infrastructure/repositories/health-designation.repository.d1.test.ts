import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { fakeWriteEffect, repositoryFake } from "@open-base/core/lib/database/context.test-support"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordHealthDesignation } from "@open-base/core/safety/health/application/record-health-designation"
import { type HealthDesignation } from "@open-base/core/safety/health/lib/health-designation-rules"
import { healthApprovalRules } from "@open-base/core/safety/health/lib/health-approval-rules"
import {
  approvalOf,
  designationOf,
  designee,
  today,
} from "@open-base/core/safety/health/test/health.test-support"
import { HealthDesignationRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-designation.repository"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const audited: Array<[string, string, number]> = []
  const designations = new HealthDesignationRepository(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId,
      requestId: "request-1",
      now: new Date("2027-04-10T01:00:00Z"),
      disclose: async () => {},
      audit: (target, id, revision) => {
        audited.push([target, id, revision])
        return []
      },
    }),
  )
  const approval = repositoryFake(VerifyApprovedSubmission, {
    execute: async (input) => ({
      approval: approvalOf(
        healthApprovalRules.healthApprovalPayloadOf(designationOf(), 1)!,
        input.number,
      ),
      guard: fakeWriteEffect({ name: "approval" }),
    }),
  })
  const save = (input: HealthDesignation, key: string = crypto.randomUUID(), active = true) =>
    new RecordHealthDesignation(createContext(db), {
      designationsRepository: designations,
      approval,
    }).execute({
      ...input,
      key,
      today,
      actorEmployeeId: designee,
      decidedByHuman: true,
      isEmployeeActiveWithAccount: active,
      accountId,
      at: new Date("2027-04-10T01:00:00Z"),
      procedure: "health_review@1",
    })
  return { db, designations, save, audited }
}

test("案、承認を受けた指定、本人の受諾、解除を版で残し、Systemの監査に識別子と版を渡す", async () => {
  const { designations, save, audited } = await setup()
  expect(await save(designationOf())).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    await save(
      designationOf({
        expected_revision: 1,
        status: "designated",
        change: { type: "designated", application_number: 7 },
      }),
    ),
  ).toEqual({ id: designationOf().id, revision: 2 })
  expect(
    await save(
      designationOf({
        expected_revision: 2,
        status: "designated",
        acknowledged_on: today,
        change: { type: "acknowledged" },
      }),
    ),
  ).toEqual({ id: designationOf().id, revision: 3 })
  expect(await designations.hasOpenFor(designee)).toBe(true)
  expect(
    await save(
      designationOf({
        expected_revision: 3,
        status: "released",
        acknowledged_on: today,
        change: { type: "released" },
      }),
    ),
  ).toEqual({ id: designationOf().id, revision: 4 })
  expect(await designations.hasOpenFor(designee)).toBe(false)
  expect(audited.map((entry) => entry[2])).toEqual([1, 2, 3, 4])
})

test("同じ冪等キーの再送は、従業員が退職した後も保存済みの版を返す", async () => {
  const { save } = await setup()
  const key = crypto.randomUUID()
  expect(await save(designationOf(), key)).toEqual({ id: designationOf().id, revision: 1 })
  expect(await save(designationOf(), key, false)).toEqual({ id: designationOf().id, revision: 1 })
})

test("triggerは同じ従業員の終わっていない指定、最初の版の受諾、受け持つ範囲の変更を拒否する", async () => {
  const { db, save } = await setup()
  await save(designationOf())
  const insert = (snapshot: object, recordId: string, revision: number) =>
    db
      .prepare(
        `INSERT INTO health_designation_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?, ?, actor_account_id, 'raw', ?, '2027-04-10T00:00:00Z', ? FROM health_designation_revisions LIMIT 1`,
      )
      .bind(recordId, revision, crypto.randomUUID(), JSON.stringify(snapshot))
      .run()
  const other = crypto.randomUUID()
  await expect(insert(designationOf({ id: other }), other, 1)).rejects.toThrow(
    /health_designation_open/,
  )
  await expect(
    insert(
      designationOf({
        expected_revision: 1,
        status: "designated",
        scopes: ["stress_check"],
        change: { type: "designated", application_number: 7 },
      }),
      designationOf().id,
      2,
    ),
  ).rejects.toThrow(/health_designation_content_fixed/)
  await expect(
    insert(
      designationOf({
        expected_revision: 1,
        status: "released",
        change: { type: "released" },
      }),
      designationOf().id,
      2,
    ),
  ).rejects.toThrow(/health_designation_transition_invalid/)
})
