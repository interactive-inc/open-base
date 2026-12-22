import { ForbiddenError, UnavailableError, ValidationError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { HealthRecordResealAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-record-reseal.adapter"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { type HealthScope } from "@open-base/core/safety/health/lib/health-designation-rules"
import { testSealer } from "@open-base/core/safety/health/test/application.test-support"
import { expect, test } from "vitest"
import { ResealHealthRecords } from "@open-base/core/safety/health/application/reseal-health-records"
import type { ResealResult, ResealSummary } from "@open-base/core/lib/crypto/reseal"

type HealthAccessAction =
  | "listed"
  | "read"
  | "recorded"
  | "audit_read"
  | "erased"
  | "retention_read"
  | "resealed"

type HealthRecordReference = Readonly<{
  type:
    | "checkup"
    | "interview"
    | "stress_check_round"
    | "stress_check_result"
    | "access_event"
    | "employee"
  id: string
  revision: number
}>

type HealthAccessEvent =
  | Readonly<{
      accountId: string
      requestId: string
      occurredAt: Date
      action: Exclude<HealthAccessAction, "resealed">
      outcome: "succeeded" | "denied"
      scope: HealthScope | null
      subjectEmployeeId: string | null
      records: ReadonlyArray<HealthRecordReference>
    }>
  | Readonly<{
      accountId: string
      requestId: string
      occurredAt: Date
      action: "resealed"
      reseal: ResealSummary
    }>

const statement = fakeWriteEffect({ name: "statement" })

function fake(result: ResealResult | UnavailableError) {
  const calls: Array<Readonly<{ fromKeyId: number; limit: number }>> = []
  const events: HealthAccessEvent[] = []
  return {
    calls,
    events,
    context: {
      sealer: testSealer,
      healthRecordResealAdapter: repositoryFake(HealthRecordResealAdapter, {
        reseal: async (
          input: Readonly<{ fromKeyId: number; limit: number }>,
          audit: (summary: ResealSummary) => object,
        ) => {
          calls.push(input)
          if (!(result instanceof Error) && result.toKeyId !== null) {
            audit({ fromKeyId: input.fromKeyId, toKeyId: result.toKeyId, rows: 3 })
          }
          return result
        },
      }),
      eventsRepository: repositoryFake(HealthAccessEventRepository, {
        prepare: (event: HealthAccessEvent) => {
          events.push(event)
          return statement
        },
      }),
    },
  }
}

const actor = {
  accountId: crypto.randomUUID(),
  requestId: "request-1",
  now: new Date("2027-04-10T01:00:00Z"),
  decidedByHuman: true,
}
const moved: ResealResult = {
  fromKeyId: 1,
  toKeyId: 2,
  resealed: [{ table: "health_record_revisions", rows: 3 }],
  remaining: 0,
}

test("暗号化し直した行を、閲覧の記録の一行に鍵の識別子と行の数だけで残す", async () => {
  const { context, calls, events } = fake(moved)
  expect(
    await new ResealHealthRecords(unitContext, context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual(moved)
  expect(calls).toEqual([{ fromKeyId: 1, limit: 10 }])
  expect(events).toEqual([
    {
      accountId: actor.accountId,
      requestId: "request-1",
      occurredAt: actor.now,
      action: "resealed",
      reseal: { fromKeyId: 1, toKeyId: 2, rows: 3 },
    },
  ])
})

test("入力が不正か人の本人でなければ、暗号化し直さない", async () => {
  for (const input of [
    { fromKeyId: 0, limit: 10 },
    { fromKeyId: 1.5, limit: 10 },
    { fromKeyId: 1, limit: 0 },
    { fromKeyId: 1, limit: 51 },
  ]) {
    const { context, calls } = fake(moved)
    const result = await new ResealHealthRecords(unitContext, context).execute({ ...input, actor })
    expect(result).toBeInstanceOf(ValidationError)
    expect(calls).toEqual([])
  }
  const { context, calls } = fake(moved)
  expect(
    await new ResealHealthRecords(unitContext, context).execute({
      fromKeyId: 1,
      limit: 10,
      actor: { ...actor, decidedByHuman: false },
    }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_human_required" })
  expect(calls).toEqual([])
})

test("暗号化し直す行が無いか開けなければ、閲覧の記録を作らない", async () => {
  const none = fake({ fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 })
  expect(
    await new ResealHealthRecords(unitContext, none.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual({
    fromKeyId: 1,
    toKeyId: null,
    resealed: [],
    remaining: 0,
  })
  expect(none.events).toEqual([])
  const failure = new UnavailableError("開けません", "sealed_json_key_unknown")
  const failed = fake(failure)
  expect(
    await new ResealHealthRecords(unitContext, failed.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toBe(failure)
  expect(failed.events).toEqual([])
})
