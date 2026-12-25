import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { PayloadTooLargeError, UnavailableError } from "@open-base/core/lib/errors"
import { SystemAuditDisclosureValue } from "@open-base/core/system/audit/domain/values/system-audit-disclosure.value"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"
import { SystemAuditEventQuery } from "@open-base/core/system/audit/interface/queries/system-audit-event-query"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

type Change = Parameters<PrepareChangeAudit["execute"]>[0]["change"]

async function save(change: Change) {
  const database = await createLocalD1Database()
  await database.batch([
    ...new PrepareChangeAudit(createContext(database)).execute({
      actorAccountId: "account",
      authorization: { permission: "example:write" },
      change,
      request: { requestId: "request" },
      occurredAt: new Date("2027-01-01T00:00:00Z"),
    }),
  ])

  return database
    .prepare(
      `SELECT event_id, actor_account_id, action, target_type, target_id, outcome, reason_code,
              authorization_json, before_json, after_json, metadata_json, occurred_at
       FROM system_audit_events`,
    )
    .first()
}

const change = {
  targetType: "example",
  targetId: "record",
  revision: 2,
  action: "example.record.saved",
}
const saved = {
  event_id: expect.any(String),
  reason_code: null,
  actor_account_id: "account",
  action: "example.record.saved",
  target_type: "example",
  target_id: "record",
  outcome: "succeeded",
  authorization_json: '{"permission":"example:write"}',
  occurred_at: Date.parse("2027-01-01T00:00:00Z"),
}

test("渡された前後と補足を、版と要求の情報と一緒に残す", async () => {
  expect(
    await save({
      ...change,
      before: { status: "active" },
      after: { status: "leave" },
      metadata: { reason: "Confirmed" },
    }),
  ).toEqual({
    ...saved,
    before_json: '{"status":"active"}',
    after_json: '{"status":"leave"}',
    metadata_json: '{"reason":"Confirmed","requestId":"request","revision":2}',
  })
})

test("前後と補足を省いた変更は、対象、版、要求の情報だけを残す", async () => {
  expect(await save({ ...change, targetId: null })).toEqual({
    ...saved,
    target_id: null,
    before_json: null,
    after_json: null,
    metadata_json: '{"requestId":"request","revision":2}',
  })
})

test("記録のIDと理由の符号を残し、版の無い対象では版を書かない", async () => {
  const eventId = "0190005f-0000-7000-8000-000000000002"

  expect(
    await save({ ...change, revision: undefined, eventId, reasonCode: "approve" }),
  ).toMatchObject({
    event_id: eventId,
    reason_code: "approve",
    metadata_json: '{"requestId":"request"}',
  })
})

test("監査に残せない値を渡されたら、文を作らずに止める", async () => {
  await expect(save({ ...change, metadata: { value: 1n } })).rejects.toBeInstanceOf(
    UnavailableError,
  )
})

test("大きすぎて監査に残せない変更は、大きさを理由に断る", async () => {
  await expect(save({ ...change, after: { value: "x".repeat(240_000) } })).rejects.toBeInstanceOf(
    PayloadTooLargeError,
  )
})

test("引用符ばかりの大きな値で列が埋まっても、残した監査を読める", async () => {
  const database = await createLocalD1Database()
  const context = createContext(database)
  const eventId = "0190005f-0000-7000-8000-000000000003"
  const value = { value: '"'.repeat(119_900) }
  await database.batch([
    ...new PrepareChangeAudit(context).execute({
      actorAccountId: "account",
      authorization: value,
      change: { ...change, eventId, before: value, after: value, metadata: value },
      request: {},
      occurredAt: new Date("2027-01-01T00:00:00Z"),
    }),
  ])

  expect(
    await new SystemAuditEventQuery(context).findById(eventId, {
      value: SystemAuditDisclosureValue.unrestricted(),
      assertions: [],
    }),
  ).toMatchObject({ eventId, afterJson: JSON.stringify(value) })
})
