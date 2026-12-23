import { ForbiddenError, UnavailableError, ValidationError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { HealthRecordResealAdapter } from "@open-base/core/safety/health/infrastructure/adapters/health-record-reseal.adapter"
import { testSealer } from "@open-base/core/safety/health/test/application.test-support"
import { expect, test } from "vitest"
import { ResealHealthRecords } from "@open-base/core/safety/health/application/reseal-health-records"

type ResealResult = Exclude<Awaited<ReturnType<HealthRecordResealAdapter["reseal"]>>, Error>

function fake(result: ResealResult | UnavailableError) {
  const calls: Array<Readonly<{ fromKeyId: number; limit: number }>> = []
  const actors: object[] = []
  return {
    calls,
    actors,
    context: {
      sealer: testSealer,
      healthRecordResealAdapter: repositoryFake(HealthRecordResealAdapter, {
        reseal: async (
          input: Readonly<{ fromKeyId: number; limit: number }>,
          by: Readonly<{ accountId: string; requestId: string; now: Date }>,
        ) => {
          calls.push(input)
          actors.push(by)
          return result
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

test("暗号化し直しに、閲覧の記録に残す主体、要求、時刻を渡す", async () => {
  const { context, calls, actors } = fake(moved)
  expect(
    await new ResealHealthRecords(unitContext, context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual(moved)
  expect(calls).toEqual([{ fromKeyId: 1, limit: 10 }])
  expect(actors).toEqual([{ accountId: actor.accountId, requestId: "request-1", now: actor.now }])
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

test("暗号化し直す行が無いか開けなければ、その結果をそのまま返す", async () => {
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
  const failure = new UnavailableError("開けません", "sealed_json_key_unknown")
  const failed = fake(failure)
  expect(
    await new ResealHealthRecords(unitContext, failed.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toBe(failure)
})
